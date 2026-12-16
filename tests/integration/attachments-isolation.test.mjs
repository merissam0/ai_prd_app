// Cross-user isolation and storage-lock tests for attachments.
// Run with: npm run test:integration  (reads .env.local; needs the attachments migration applied).
// Each run signs up two throwaway users. Delete the "att-*@mailinator.com" users in Supabase when convenient.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(URL_ && KEY, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set");

const BUCKET = "prd-attachments";
const PNG12 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

async function signUp() {
  const email = `att-${randomBytes(6).toString("hex")}@mailinator.com`;
  const password = randomBytes(12).toString("hex");
  const res = await fetch(`${URL_}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: KEY, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  assert.ok(body.access_token, `sign-up failed: ${res.status} ${body.error_code ?? ""}`);
  return { token: body.access_token, id: body.user.id };
}

const rest = (user, path, init = {}) =>
  fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: KEY,
      ...(user ? { authorization: `Bearer ${user.token}` } : {}),
      "content-type": "application/json",
      prefer: "return=representation",
      ...init.headers,
    },
  });

const storage = (user, path, init = {}) =>
  fetch(`${URL_}/storage/v1/${path}`, {
    ...init,
    headers: { apikey: KEY, authorization: `Bearer ${user.token}`, ...init.headers },
  });

/** Creates an attachments row for `owner` and returns its ids and path. */
async function makeRow(owner, prdId, overrides = {}) {
  const id = randomUUID();
  const path = `${owner.id}/${prdId}/${id}.png`;
  const res = await rest(owner, "attachments", {
    method: "POST",
    body: JSON.stringify({
      id, user_id: owner.id, prd_id: prdId, kind: "image", mime: "image/png",
      size_bytes: 12, original_name: "mock.png", storage_path: path, ...overrides,
    }),
  });
  return { res, id, path };
}

const signedUploadUrl = async (user, path) => {
  const res = await storage(user, `object/upload/sign/${BUCKET}/${path}`, {
    method: "POST",
    headers: { "x-upsert": "false", "content-type": "application/json" },
    body: "{}",
  });
  const body = await res.json().catch(() => ({}));
  return { res, url: body.url ? `${URL_}/storage/v1${body.url}` : null };
};

const put = (url, body, type = "image/png") =>
  fetch(url, { method: "PUT", headers: { "content-type": type }, body });

let A, B, prdA, rowA;

before(async () => {
  A = await signUp();
  B = await signUp();
  const res = await rest(A, "prds", { method: "POST", body: JSON.stringify({ title: "isolation test" }) });
  assert.equal(res.status, 201, "A creates a PRD");
  prdA = (await res.json())[0].id;
  const v = await rest(A, "prd_versions", {
    method: "POST",
    body: JSON.stringify({ prd_id: prdA, version_number: 1, content: "text" }),
  });
  assert.equal(v.status, 201);
});

after(async () => {
  // Deleting the PRD cascades to its attachments rows.
  if (A && prdA) await rest(A, `prds?id=eq.${prdA}`, { method: "DELETE" });
});

test("owner can insert an attachments row for their own PRD", async () => {
  const r = await makeRow(A, prdA);
  assert.equal(r.res.status, 201);
  rowA = r;
});

test("another user sees none of the owner's rows, even by id", async () => {
  const all = await (await rest(B, "attachments?select=id")).json();
  assert.deepEqual(all, []);
  const byId = await (await rest(B, `attachments?id=eq.${rowA.id}&select=id`)).json();
  assert.deepEqual(byId, []);
});

test("another user cannot attach a row to the owner's PRD (composite foreign key)", async () => {
  const r = await makeRow(B, prdA);
  assert.ok(!r.res.ok, `expected rejection, got ${r.res.status}`);
});

test("another user cannot insert a row claiming the owner's user_id", async () => {
  const id = randomUUID();
  const res = await rest(B, "attachments", {
    method: "POST",
    body: JSON.stringify({
      id, user_id: A.id, prd_id: prdA, kind: "image", mime: "image/png", size_bytes: 12,
      original_name: "forged.png", storage_path: `${A.id}/${prdA}/${id}.png`,
    }),
  });
  assert.ok(!res.ok, `expected rejection, got ${res.status}`);
});

test("the database refuses a storage_path outside {user}/{prd}/{id}.ext", async () => {
  const r = await makeRow(A, prdA, { storage_path: `${B.id}/${prdA}/${randomUUID()}.png` });
  assert.ok(!r.res.ok, `expected rejection, got ${r.res.status}`);
});

test("another user cannot update or delete the owner's row", async () => {
  const upd = await rest(B, `attachments?id=eq.${rowA.id}`, { method: "PATCH", body: JSON.stringify({ original_name: "x" }) });
  assert.ok(upd.status === 204 || upd.status === 200 || upd.status === 403);
  const del = await rest(B, `attachments?id=eq.${rowA.id}`, { method: "DELETE" });
  assert.ok(del.status === 204 || del.status === 200);
  const still = await (await rest(A, `attachments?id=eq.${rowA.id}&select=original_name`)).json();
  assert.deepEqual(still, [{ original_name: "mock.png" }], "row must be untouched");
});

test("the owner cannot update their own row either (no update policy)", async () => {
  await rest(A, `attachments?id=eq.${rowA.id}`, { method: "PATCH", body: JSON.stringify({ original_name: "renamed.png" }) });
  const now = await (await rest(A, `attachments?id=eq.${rowA.id}&select=original_name`)).json();
  assert.equal(now[0].original_name, "mock.png");
});

test("signed-out requests are refused on the table", async () => {
  assert.equal((await rest(null, "attachments?select=id")).status, 401);
  const res = await rest(null, "attachments", { method: "POST", body: "{}" });
  assert.equal(res.status, 401);
});

test("owner uploads a real PNG header through a signed URL", async () => {
  const { res, url } = await signedUploadUrl(A, rowA.path);
  assert.equal(res.status, 200, "signed URL issued");
  const up = await put(url, PNG12);
  assert.equal(up.status, 200, `upload: ${up.status} ${await up.text()}`);
});

test("the signed URL cannot overwrite an existing object", async () => {
  const { res, url } = await signedUploadUrl(A, rowA.path);
  if (!res.ok) return; // refusing to issue a URL for an existing object is also fine
  const up = await put(url, PNG12);
  assert.ok(!up.ok, `overwrite must be refused, got ${up.status}`);
});

test("another user cannot get an upload URL under the owner's folder", async () => {
  const { res } = await signedUploadUrl(B, `${A.id}/${prdA}/${randomUUID()}.png`);
  assert.ok(!res.ok, `expected rejection, got ${res.status}`);
});

test("another user cannot download or list the owner's object", async () => {
  const dl = await storage(B, `object/authenticated/${BUCKET}/${rowA.path}`);
  assert.ok(!dl.ok, `expected refusal, got ${dl.status}`);
  const ls = await storage(B, `object/list/${BUCKET}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ prefix: `${A.id}/${prdA}`, limit: 10 }),
  });
  assert.deepEqual(await ls.json(), []);
});

test("a user cannot get an upload URL for a path with no attachments row", async () => {
  const { res } = await signedUploadUrl(A, `${A.id}/${prdA}/${randomUUID()}.png`);
  assert.ok(!res.ok, `expected rejection, got ${res.status}`);
});

test("the bucket refuses text/html even through a valid signed URL", async () => {
  const r = await makeRow(A, prdA);
  assert.equal(r.res.status, 201);
  const { url } = await signedUploadUrl(A, r.path);
  const up = await put(url, "<html>hi</html>", "text/html");
  assert.ok(!up.ok, `expected refusal, got ${up.status}`);
});

test("the bucket refuses an 11 MB body", async () => {
  const r = await makeRow(A, prdA);
  assert.equal(r.res.status, 201);
  const { url } = await signedUploadUrl(A, r.path);
  const up = await put(url, new Uint8Array(11 * 1024 * 1024));
  assert.ok(!up.ok, `expected refusal, got ${up.status}`);
});

test("the owner can delete their object, after which it is gone", async () => {
  const del = await storage(A, `object/${BUCKET}/${rowA.path}`, { method: "DELETE" });
  assert.ok(del.ok, `delete: ${del.status}`);
  const dl = await storage(A, `object/authenticated/${BUCKET}/${rowA.path}`);
  assert.ok(dl.status === 400 || dl.status === 404, `expected gone, got ${dl.status}`);
});

// KNOWN SUPABASE BEHAVIOUR, pinned on purpose: a signed upload URL keeps working for two hours even after the object
// and its row were deleted, so a late PUT can recreate a file nothing points at. The app cannot prevent that, so it
// cleans up by listing the PRD's storage folder (reapOrphanObjects, removeAllForPrd), not by rows alone.
// If this test starts failing, Supabase changed the behaviour: the reaper may no longer be needed.
test("known limitation: a signed upload URL can recreate an object after its file and row were deleted", async () => {
  const r = await makeRow(A, prdA);
  assert.equal(r.res.status, 201);
  const { url } = await signedUploadUrl(A, r.path);
  assert.equal((await put(url, PNG12)).status, 200, "first upload");
  assert.ok((await storage(A, `object/${BUCKET}/${r.path}`, { method: "DELETE" })).ok);
  assert.ok((await rest(A, `attachments?id=eq.${r.id}`, { method: "DELETE" })).ok);
  assert.equal((await put(url, PNG12)).status, 200, "re-PUT recreates the orphan (known)");
  // The owner can still remove it by path, which is what the app's folder-based cleanup does.
  assert.ok((await storage(A, `object/${BUCKET}/${r.path}`, { method: "DELETE" })).ok);
});

test("the database caps attachments per PRD even when rows are inserted directly", async () => {
  const prd = (await (await rest(A, "prds", { method: "POST", body: JSON.stringify({ title: "cap test" }) })).json())[0].id;
  await rest(A, "prd_versions", { method: "POST", body: JSON.stringify({ prd_id: prd, version_number: 1, content: "x" }) });
  const statuses = [];
  for (let i = 0; i < 8; i++) statuses.push((await makeRow(A, prd)).res.status);
  await rest(A, `prds?id=eq.${prd}`, { method: "DELETE" });
  assert.equal(statuses.filter((s) => s === 201).length, 6, `statuses: ${statuses}`);
});

// ---- PDF attachments (PR B; needs 20261217000000_pdf_attachments.sql applied) ----
const PDF_BYTES = new TextEncoder().encode("%PDF-1.4\n% test\n");

/** A row for a PDF: path ends in .pdf, kind and mime say pdf. */
async function makePdfRow(owner, prdId, overrides = {}) {
  const id = randomUUID();
  const res = await rest(owner, "attachments", {
    method: "POST",
    body: JSON.stringify({
      id, user_id: owner.id, prd_id: prdId, kind: "pdf", mime: "application/pdf", size_bytes: PDF_BYTES.length,
      original_name: "spec.pdf", storage_path: `${owner.id}/${prdId}/${id}.pdf`, ...overrides,
    }),
  });
  return { res, id, path: `${owner.id}/${prdId}/${id}.pdf` };
}

async function freshPrd(owner, title) {
  const prd = (await (await rest(owner, "prds", { method: "POST", body: JSON.stringify({ title }) })).json())[0].id;
  await rest(owner, "prd_versions", { method: "POST", body: JSON.stringify({ prd_id: prd, version_number: 1, content: "x" }) });
  return prd;
}

test("PDF: the owner can add a PDF row and upload a %PDF- body through a signed URL", async () => {
  const prd = await freshPrd(A, "pdf ok");
  const r = await makePdfRow(A, prd);
  assert.equal(r.res.status, 201, `row: ${r.res.status}`);
  const { res, url } = await signedUploadUrl(A, r.path);
  assert.equal(res.status, 200);
  const up = await put(url, PDF_BYTES, "application/pdf");
  assert.equal(up.status, 200, `upload: ${up.status} ${await up.text()}`);
  // another user cannot read it
  const dl = await storage(B, `object/authenticated/${BUCKET}/${r.path}`);
  assert.ok(!dl.ok, `expected refusal, got ${dl.status}`);
  await rest(A, `prds?id=eq.${prd}`, { method: "DELETE" });
});

test("PDF: kind and mime must agree (pdf kind with a png mime, and the reverse, are refused)", async () => {
  const prd = await freshPrd(A, "pdf pairing");
  const a = await makePdfRow(A, prd, { mime: "image/png" });
  assert.ok(!a.res.ok, `pdf kind + png mime accepted: ${a.res.status}`);
  const id = randomUUID();
  const b = await makeRow(A, prd, { id, kind: "image", mime: "application/pdf" });
  assert.ok(!b.res.ok, `image kind + pdf mime accepted: ${b.res.status}`);
  await rest(A, `prds?id=eq.${prd}`, { method: "DELETE" });
});

test("PDF: the extension must agree with the kind (a .pdf path on an image row is refused)", async () => {
  const prd = await freshPrd(A, "pdf ext");
  const id = randomUUID();
  const r = await makeRow(A, prd, { id, storage_path: `${A.id}/${prd}/${id}.pdf` });
  assert.ok(!r.res.ok, `expected refusal, got ${r.res.status}`);
  await rest(A, `prds?id=eq.${prd}`, { method: "DELETE" });
});

test("PDF: the database allows 2 PDFs per PRD and refuses the 3rd, while images still fit", async () => {
  const prd = await freshPrd(A, "pdf cap");
  const statuses = [];
  for (let i = 0; i < 3; i++) statuses.push((await makePdfRow(A, prd)).res.status);
  assert.deepEqual(statuses.map((s) => s === 201), [true, true, false], `statuses: ${statuses}`);
  assert.equal((await makeRow(A, prd)).res.status, 201, "an image still fits next to 2 PDFs");
  await rest(A, `prds?id=eq.${prd}`, { method: "DELETE" });
});

test("PDF: a PDF over 10 MB is refused, and an image over 5 MB is refused", async () => {
  const prd = await freshPrd(A, "pdf size");
  const bigPdf = await makePdfRow(A, prd, { size_bytes: 10 * 1024 * 1024 + 1 });
  assert.ok(!bigPdf.res.ok, `11 MB pdf accepted: ${bigPdf.res.status}`);
  const bigImg = await makeRow(A, prd, { size_bytes: 5 * 1024 * 1024 + 1 });
  assert.ok(!bigImg.res.ok, `5 MB+1 image accepted: ${bigImg.res.status}`);
  const okPdf = await makePdfRow(A, prd, { size_bytes: 10 * 1024 * 1024 });
  assert.equal(okPdf.res.status, 201, "a 10 MB PDF is allowed");
  await rest(A, `prds?id=eq.${prd}`, { method: "DELETE" });
});

test("PDF: 2 PDFs of 10 MB plus an image pass 20 MB, so the image is refused", async () => {
  const prd = await freshPrd(A, "pdf total");
  const size = 10 * 1024 * 1024;
  assert.equal((await makePdfRow(A, prd, { size_bytes: size })).res.status, 201);
  assert.equal((await makePdfRow(A, prd, { size_bytes: size })).res.status, 201);
  const img = await makeRow(A, prd, { size_bytes: 1024 });
  assert.ok(!img.res.ok, `expected the 20 MB total to refuse this, got ${img.res.status}`);
  await rest(A, `prds?id=eq.${prd}`, { method: "DELETE" });
});

test("PDF: the bucket still refuses text/html on a .pdf path", async () => {
  const prd = await freshPrd(A, "pdf html");
  const r = await makePdfRow(A, prd);
  assert.equal(r.res.status, 201);
  const { url } = await signedUploadUrl(A, r.path);
  const up = await put(url, "<html>hi</html>", "text/html");
  assert.ok(!up.ok, `expected refusal, got ${up.status}`);
  await rest(A, `prds?id=eq.${prd}`, { method: "DELETE" });
});
