// Product documents (RAG): can user B see, search, change or fill up user A's library, and do the database limits hold
// when the API is called directly?
//
// Run with: npm run test:integration (needs .env.local, the live dev project WITH migration 20261221000000_knowledge.sql,
// and "Confirm email" off). Run it alone; the tests share state and depend on order. Vectors here are made up (a 1 in
// one position, zeros elsewhere), so no embedding call and no cost. Each run signs up two att-*@mailinator.com users
// and cannot delete them (nor their insert-only usage rows): delete them in Supabase now and then.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { DAILY_DOC_UPLOADS, MAX_CHUNKS_PER_USER, MAX_DOCS_PER_USER } from "../../src/lib/limits.ts";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(URL_ && KEY, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set");

async function signUp() {
  const email = `att-${randomBytes(6).toString("hex")}@mailinator.com`;
  const password = randomBytes(12).toString("hex");
  const res = await fetch(`${URL_}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: KEY, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  assert.ok(body.access_token, `sign-up returned no session (${res.status} ${body.error_code ?? ""}). Is "Confirm email" off?`);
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
const json = (o) => JSON.stringify(o);
const rpc = (user, name, args) => rest(user, `rpc/${name}`, { method: "POST", body: json(args) });

async function list(res) {
  const body = await res.json().catch(() => null);
  assert.equal(res.status, 200, `expected 200, got ${res.status}: ${JSON.stringify(body)}`);
  assert.ok(Array.isArray(body), `expected a list, got ${JSON.stringify(body)}`);
  return body;
}
async function refused(res, statuses, code) {
  const body = await res.json().catch(() => ({}));
  assert.ok(statuses.includes(res.status), `expected status ${statuses.join("/")}, got ${res.status}: ${JSON.stringify(body)}`);
  assert.equal(body.code, code, `expected error code ${code}, got ${JSON.stringify(body)}`);
}
/** A write that must change nothing: 403 (no privilege) or 200 with no rows. */
async function noEffect(res) {
  const body = await res.json().catch(() => null);
  if (res.status === 200) assert.deepEqual(body, [], `write changed rows: ${JSON.stringify(body)}`);
  else {
    assert.equal(res.status, 403, `expected 200 (no rows) or 403, got ${res.status}: ${JSON.stringify(body)}`);
    assert.equal(body?.code, RLS);
  }
}

const RLS = "42501";
const FK = "23503";
const CHECK = "23514";
const DIMS = 1536;
/** A made-up vector: 1 at `i`, 0 elsewhere. Two of these with different `i` have cosine similarity 0; the same `i`, 1. */
const vec = (i) => `[${Array.from({ length: DIMS }, (_, j) => (j === i ? 1 : 0)).join(",")}]`;

let A, B, docA, chunkA0, chunkA1, prdA, versionA;

async function addDoc(user, title = "Billing architecture", charCount = 500) {
  const res = await rest(user, "knowledge_docs", { method: "POST", body: json({ title, char_count: charCount }) });
  return res;
}

before(async () => {
  A = await signUp();
  B = await signUp();

  const d = await addDoc(A);
  assert.equal(d.status, 201, "A adds a document");
  docA = (await d.json())[0].id;

  const c = await rest(A, "knowledge_chunks", {
    method: "POST",
    body: json([
      { doc_id: docA, position: 0, content: "A's secret billing passage", embedding: vec(0) },
      { doc_id: docA, position: 1, content: "A's secret auth passage", embedding: vec(1) },
    ]),
  });
  assert.equal(c.status, 201, `A adds chunks: ${await c.clone().text()}`);
  const rows = await c.json();
  chunkA0 = rows.find((r) => r.position === 0).id;
  chunkA1 = rows.find((r) => r.position === 1).id;

  const p = await rest(A, "prds", { method: "POST", body: json({ title: "A's PRD for sources" }) });
  prdA = (await p.json())[0].id;
  const v = await rest(A, "prd_versions", { method: "POST", body: json({ prd_id: prdA, version_number: 1, content: "text" }) });
  versionA = (await v.json())[0].id;
});

after(async () => {
  if (A) {
    await list(await rest(A, `knowledge_docs?user_id=eq.${A.id}`, { method: "DELETE" })); // cascades to chunks
    await list(await rest(A, `prds?user_id=eq.${A.id}`, { method: "DELETE" }));
  }
  if (B) await list(await rest(B, `knowledge_docs?user_id=eq.${B.id}`, { method: "DELETE" }));
});

test("A can read A's own document and passages (positive control)", async () => {
  assert.equal((await list(await rest(A, "knowledge_docs"))).length, 1);
  assert.equal((await list(await rest(A, "knowledge_chunks"))).length, 2);
});

test("B sees none of A's documents or passages", async () => {
  assert.deepEqual(await list(await rest(B, "knowledge_docs")), []);
  assert.deepEqual(await list(await rest(B, "knowledge_chunks")), []);
  assert.deepEqual(await list(await rest(B, `knowledge_chunks?doc_id=eq.${docA}`)), []);
});

test("the search function: A finds A's passage with similarity 1 and its title; B, asking with the very same vector, gets nothing", async () => {
  const mine = await list(await rpc(A, "match_knowledge_chunks", { query_embedding: vec(0), match_count: 5 }));
  assert.equal(mine.length, 2);
  assert.equal(mine[0].chunk_id, chunkA0);
  assert.equal(mine[0].doc_title, "Billing architecture");
  assert.equal(mine[0].content, "A's secret billing passage");
  assert.ok(Math.abs(mine[0].similarity - 1) < 1e-6, `similarity ${mine[0].similarity}`);
  assert.ok(Math.abs(mine[1].similarity) < 1e-6);
  assert.equal((await list(await rpc(A, "match_knowledge_chunks", { query_embedding: vec(0), match_count: 1 }))).length, 1);

  assert.deepEqual(await list(await rpc(B, "match_knowledge_chunks", { query_embedding: vec(0), match_count: 5 })), []);
  assert.deepEqual(await list(await rpc(B, "match_knowledge_chunks", { query_embedding: vec(1), match_count: 20 })), []);
});

test("signed-out callers are refused on the tables and the functions", async () => {
  for (const t of ["knowledge_docs", "knowledge_chunks", "knowledge_upload_usage"]) await refused(await rest(null, t), [401, 403], RLS);
  await refused(await rpc(null, "match_knowledge_chunks", { query_embedding: vec(0), match_count: 5 }), [401, 403], RLS);
  await refused(await rpc(null, "reserve_doc_upload", {}), [401, 403], RLS);
});

test("B cannot attach a passage to A's document, with B's id (composite key) or with A's (row policy)", async () => {
  await refused(
    await rest(B, "knowledge_chunks", { method: "POST", body: json({ doc_id: docA, position: 9, content: "planted", embedding: vec(5) }) }),
    [409],
    FK,
  );
  await refused(
    await rest(B, "knowledge_chunks", { method: "POST", body: json({ user_id: A.id, doc_id: docA, position: 9, content: "planted", embedding: vec(5) }) }),
    [403],
    RLS,
  );
  assert.equal((await list(await rest(A, "knowledge_chunks"))).length, 2, "nothing was planted");
});

test("B cannot add a document in A's name", async () => {
  await refused(await rest(B, "knowledge_docs", { method: "POST", body: json({ user_id: A.id, title: "fake", char_count: 100 }) }), [403], RLS);
});

test("B cannot update or delete A's documents or passages, and they survive", async () => {
  await noEffect(await rest(B, `knowledge_docs?id=eq.${docA}`, { method: "PATCH", body: json({ title: "hijacked" }) }));
  await noEffect(await rest(B, `knowledge_docs?id=eq.${docA}`, { method: "DELETE" }));
  await noEffect(await rest(B, `knowledge_chunks?id=eq.${chunkA0}`, { method: "PATCH", body: json({ content: "hijacked" }) }));
  await noEffect(await rest(B, `knowledge_chunks?id=eq.${chunkA0}`, { method: "DELETE" }));
  const docs = await list(await rest(A, `knowledge_docs?id=eq.${docA}`));
  assert.equal(docs[0].title, "Billing architecture");
  const chunks = await list(await rest(A, `knowledge_chunks?id=eq.${chunkA0}`));
  assert.equal(chunks[0].content, "A's secret billing passage");
});

test("A cannot edit passages either (no update privilege)", async () => {
  await noEffect(await rest(A, `knowledge_chunks?id=eq.${chunkA1}`, { method: "PATCH", body: json({ content: "changed" }) }));
});

test("size checks hold when the API is called directly", async () => {
  await refused(await addDoc(A, "", 500), [400], CHECK);
  await refused(await addDoc(A, "t".repeat(121), 500), [400], CHECK);
  await refused(await addDoc(A, "ok", 10), [400], CHECK);
  await refused(await addDoc(A, "ok", 60_001), [400], CHECK);
  await refused(
    await rest(A, "knowledge_chunks", { method: "POST", body: json({ doc_id: docA, position: 5, content: "c".repeat(2001), embedding: vec(2) }) }),
    [400],
    CHECK,
  );
  await refused(
    await rest(A, "knowledge_chunks", { method: "POST", body: json({ doc_id: docA, position: 5, content: "", embedding: vec(2) }) }),
    [400],
    CHECK,
  );
  assert.equal((await list(await rest(A, "knowledge_docs"))).length, 1);
});

test("a wrong-size vector is refused", async () => {
  const res = await rest(A, "knowledge_chunks", { method: "POST", body: json({ doc_id: docA, position: 5, content: "x", embedding: "[1,2,3]" }) });
  assert.equal(res.status, 400, await res.text());
});

test("messages.sources: A can store titles and read them back, B cannot see them, and more than the cap is refused", async () => {
  const ok = await rest(A, "messages", {
    method: "POST",
    body: json({ prd_id: prdA, version_id: versionA, role: "assistant", persona: "cto", content: "reply", sources: ["Billing architecture", "Auth notes"] }),
  });
  assert.equal(ok.status, 201, await ok.clone().text());
  const mine = await list(await rest(A, `messages?prd_id=eq.${prdA}&select=sources`));
  assert.deepEqual(mine[0].sources, ["Billing architecture", "Auth notes"]);
  assert.deepEqual(await list(await rest(B, `messages?prd_id=eq.${prdA}&select=sources`)), []);
  await refused(
    await rest(A, "messages", {
      method: "POST",
      body: json({ prd_id: prdA, version_id: versionA, role: "assistant", persona: "cto", content: "r2", sources: ["1", "2", "3", "4", "5", "6", "7"] }),
    }),
    [400],
    CHECK,
  );
});

test(`a user cannot hold more than ${MAX_DOCS_PER_USER} documents, even in parallel`, async () => {
  const attempts = MAX_DOCS_PER_USER + 5;
  const results = await Promise.all(Array.from({ length: attempts }, (_, i) => addDoc(A, `extra ${i}`, 500)));
  const created = results.filter((r) => r.status === 201).length;
  assert.equal(created, MAX_DOCS_PER_USER - 1, "A had one document already");
  for (const r of results.filter((r) => r.status !== 201)) await refused(r, [400], CHECK);
  assert.equal((await list(await rest(A, "knowledge_docs"))).length, MAX_DOCS_PER_USER);
});

test(`a user cannot hold more than ${MAX_CHUNKS_PER_USER} passages`, async () => {
  const room = MAX_CHUNKS_PER_USER - 2;
  const zero = `[${new Array(DIMS).fill(0).join(",")}]`;
  const fill = await rest(A, "knowledge_chunks", {
    method: "POST",
    headers: { prefer: "return=minimal" },
    body: json(Array.from({ length: room }, (_, i) => ({ doc_id: docA, position: 100 + i, content: `filler ${i}`, embedding: zero }))),
  });
  assert.equal(fill.status, 201, `fill to the limit: ${await fill.text()}`);
  assert.equal((await rest(A, "knowledge_chunks?select=id", { headers: { prefer: "count=exact", range: "0-0" } })).headers.get("content-range")?.split("/")[1], String(MAX_CHUNKS_PER_USER));
  await refused(
    await rest(A, "knowledge_chunks", { method: "POST", body: json({ doc_id: docA, position: 999, content: "one too many", embedding: zero }) }),
    [400],
    CHECK,
  );
});

test(`only ${DAILY_DOC_UPLOADS} document uploads a day are allowed, counted atomically, and one user's count is not another's`, async () => {
  const calls = await Promise.all(Array.from({ length: DAILY_DOC_UPLOADS + 5 }, () => rpc(B, "reserve_doc_upload", {})));
  const answers = await Promise.all(calls.map((r) => r.json()));
  assert.equal(answers.filter((a) => a === true).length, DAILY_DOC_UPLOADS);
  assert.equal(answers.filter((a) => a === false).length, 5);
  assert.equal(await (await rpc(A, "reserve_doc_upload", {})).json(), true, "A is not affected by B's uploads");
  // insert-only: a user cannot erase their own count
  await noEffect(await rest(B, `knowledge_upload_usage?user_id=eq.${B.id}`, { method: "DELETE" }));
  assert.equal(await (await rpc(B, "reserve_doc_upload", {})).json(), false, "still capped after trying to delete the usage rows");
});

test("deleting a document removes its passages", async () => {
  await list(await rest(A, `knowledge_docs?id=eq.${docA}`, { method: "DELETE" }));
  assert.deepEqual(await list(await rest(A, `knowledge_chunks?doc_id=eq.${docA}`)), []);
});
