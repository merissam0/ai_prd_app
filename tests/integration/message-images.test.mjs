// Images on messages: can user B read, list, overwrite, delete or point at user A's images, and do the database and
// bucket limits hold when the API is called directly?
//
// Run with: npm run test:integration (needs .env.local, the live dev project WITH migration
// 20261222010000_message_images.sql, and "Confirm email" off). Run it alone; the tests share state and depend on order.
// Each run signs up two att-*@mailinator.com users and cannot delete them: delete them in Supabase now and then.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { MAX_IMAGES_PER_USER, MAX_IMAGE_BYTES } from "../../src/lib/limits.ts";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(URL_ && KEY, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set");

// A real 1x1 PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const CHECK = "23514";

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
    headers: { apikey: KEY, authorization: `Bearer ${user.token}`, "content-type": "application/json", prefer: "return=representation", ...init.headers },
  });
const json = (o) => JSON.stringify(o);

const store = (user, method, path, init = {}) =>
  fetch(`${URL_}/storage/v1/${path}`, { method, ...init, headers: { apikey: KEY, authorization: `Bearer ${user.token}`, ...init.headers } });
const upload = (user, objectPath, body, type = "image/png", extra = {}) =>
  store(user, "POST", `object/message-images/${objectPath}`, { body, headers: { "content-type": type, ...extra } });
const download = (user, objectPath) => store(user, "GET", `object/authenticated/message-images/${objectPath}`);

async function refused(res, statuses, code) {
  const body = await res.json().catch(() => ({}));
  assert.ok(statuses.includes(res.status), `expected status ${statuses.join("/")}, got ${res.status}: ${JSON.stringify(body)}`);
  if (code) assert.equal(body.code, code, `expected error code ${code}, got ${JSON.stringify(body)}`);
}

let A, B, prdA, versionA, prdB, versionB, pathA;
const created = []; // objects to remove at the end, as their owners

async function makePrd(user, title) {
  const p = await rest(user, "prds", { method: "POST", body: json({ title }) });
  assert.equal(p.status, 201);
  const prd = (await p.json())[0].id;
  const v = await rest(user, "prd_versions", { method: "POST", body: json({ prd_id: prd, version_number: 1, content: "text" }) });
  assert.equal(v.status, 201);
  return { prd, version: (await v.json())[0].id };
}

before(async () => {
  A = await signUp();
  B = await signUp();
  ({ prd: prdA, version: versionA } = await makePrd(A, "A's PRD"));
  ({ prd: prdB, version: versionB } = await makePrd(B, "B's PRD"));
  pathA = `${A.id}/${prdA}/${randomUUID()}.png`;
});

after(async () => {
  for (const { user, path } of created) await store(user, "DELETE", `object/message-images/${path}`);
});

const userMessage = (user, prd, version, extra = {}) => ({ user_id: user.id, prd_id: prd, version_id: version, role: "user", content: "see image", ...extra });

test("A can store an image in the own folder and read the same bytes back", async () => {
  const up = await upload(A, pathA, PNG);
  assert.equal(up.status, 200, await up.clone().text());
  created.push({ user: A, path: pathA });
  const down = await download(A, pathA);
  assert.equal(down.status, 200);
  assert.deepEqual(Buffer.from(await down.arrayBuffer()), PNG);
});

test("B cannot read, list, overwrite or delete A's image, and it is unchanged afterwards", async () => {
  assert.notEqual((await download(B, pathA)).status, 200, "B must not read it");
  const list = await store(B, "POST", "object/list/message-images", { body: json({ prefix: `${A.id}/${prdA}/`, limit: 100 }), headers: { "content-type": "application/json" } });
  assert.deepEqual(await list.json().catch(() => []), [], "B lists nothing in A's folder");
  const ownList = await store(A, "POST", "object/list/message-images", { body: json({ prefix: `${A.id}/${prdA}/`, limit: 100 }), headers: { "content-type": "application/json" } });
  assert.equal((await ownList.json()).length, 1, "control: A lists the image in A's own folder");
  const over = await upload(B, pathA, Buffer.from("overwritten"), "image/png", { "x-upsert": "true" });
  assert.notEqual(over.status, 200, "B must not overwrite");
  await store(B, "DELETE", `object/message-images/${pathA}`);
  const down = await download(A, pathA);
  assert.equal(down.status, 200, "A can still read it");
  assert.deepEqual(Buffer.from(await down.arrayBuffer()), PNG, "and it is unchanged");
});

test("B cannot upload into A's folder or into a folder that is not B's own id", async () => {
  const own = `${B.id}/${prdB}/${randomUUID()}.png`;
  const ok = await upload(B, own, PNG);
  assert.equal(ok.status, 200, `control: B can upload into B's own folder (${await ok.clone().text()})`);
  created.push({ user: B, path: own });
  assert.notEqual((await upload(B, `${A.id}/${prdA}/${randomUUID()}.png`, PNG)).status, 200);
  assert.notEqual((await upload(B, `${randomUUID()}/${prdB}/${randomUUID()}.png`, PNG)).status, 200);
  assert.notEqual((await upload(B, `loose-${randomUUID()}.png`, PNG)).status, 200, "no folder at all");
});

test("the bucket refuses an object over the size limit and a type that is not an allowed image", async () => {
  const big = Buffer.alloc(MAX_IMAGE_BYTES + 1024, 1);
  assert.notEqual((await upload(B, `${B.id}/${prdB}/${randomUUID()}.png`, big)).status, 200, "over 4 MB");
  assert.notEqual((await upload(B, `${B.id}/${prdB}/${randomUUID()}.gif`, PNG, "image/gif")).status, 200, "gif");
  assert.notEqual((await upload(B, `${B.id}/${prdB}/${randomUUID()}.txt`, Buffer.from("hi"), "text/plain")).status, 200, "text");
});

test("a message row needs image_path and image_mime together, an allowed type, the owner's folder and a user role", async () => {
  const mid = () => randomUUID();
  const ownPath = (user, prd) => `${user.id}/${prd}/${mid()}.png`;
  const post = (row) => rest(B, "messages", { method: "POST", body: json(row) });
  await refused(await post(userMessage(B, prdB, versionB, { image_path: ownPath(B, prdB) })), [400], CHECK);
  await refused(await post(userMessage(B, prdB, versionB, { image_mime: "image/png" })), [400], CHECK);
  await refused(await post(userMessage(B, prdB, versionB, { image_path: ownPath(B, prdB), image_mime: "image/gif" })), [400], CHECK);
  await refused(await post(userMessage(B, prdB, versionB, { image_path: ownPath(A, prdA), image_mime: "image/png" })), [400], CHECK); // A's folder
  await refused(await post({ ...userMessage(B, prdB, versionB, { image_path: ownPath(B, prdB), image_mime: "image/png" }), role: "assistant", persona: "cto" }), [400], CHECK);
  await refused(await post(userMessage(B, prdB, versionB, { image_path: "x".repeat(201), image_mime: "image/png" })), [400], CHECK);
  // Shape: no `..`, no empty segment, not a made-up name, and the extension must match the type.
  await refused(await post(userMessage(B, prdB, versionB, { image_path: `${B.id}/../${mid()}.png`, image_mime: "image/png" })), [400], CHECK);
  await refused(await post(userMessage(B, prdB, versionB, { image_path: `${B.id}//${mid()}.png`, image_mime: "image/png" })), [400], CHECK);
  await refused(await post(userMessage(B, prdB, versionB, { image_path: `${B.id}/${prdB}/photo.png`, image_mime: "image/png" })), [400], CHECK);
  await refused(await post(userMessage(B, prdB, versionB, { image_path: ownPath(B, prdB), image_mime: "image/webp" })), [400], CHECK); // .png with webp
  const ok = await post(userMessage(B, prdB, versionB, { image_path: ownPath(B, prdB), image_mime: "image/png" }));
  assert.equal(ok.status, 201, await ok.clone().text());
});

test("B cannot read A's message row, so the image route has nothing to serve B", async () => {
  const mid = randomUUID();
  const res = await rest(A, "messages", { method: "POST", body: json(userMessage(A, prdA, versionA, { id: mid, image_path: pathA, image_mime: "image/png" })) });
  assert.equal(res.status, 201, await res.clone().text());
  const own = await rest(A, `messages?id=eq.${mid}&select=id,image_path`);
  assert.equal((await own.json()).length, 1);
  const other = await rest(B, `messages?id=eq.${mid}&select=id,image_path`);
  assert.deepEqual(await other.json(), [], "B sees no row for A's image message");
});

test("a user cannot hold more than 100 messages with an image, even by calling the API directly", async () => {
  // B already has one from the check test; fill up to the cap in one request, then one more must be refused.
  const have = await (await rest(B, "messages?image_path=not.is.null&select=id")).json();
  const rows = Array.from({ length: MAX_IMAGES_PER_USER - have.length }, () =>
    userMessage(B, prdB, versionB, { image_path: `${B.id}/${prdB}/${randomUUID()}.png`, image_mime: "image/png" }),
  );
  const fill = await rest(B, "messages", { method: "POST", body: json(rows) });
  assert.equal(fill.status, 201, await fill.clone().text());
  const extra = await rest(B, "messages", { method: "POST", body: json(userMessage(B, prdB, versionB, { image_path: `${B.id}/${prdB}/${randomUUID()}.png`, image_mime: "image/png" })) });
  await refused(extra, [400], CHECK);
  const plain = await rest(B, "messages", { method: "POST", body: json(userMessage(B, prdB, versionB)) });
  assert.equal(plain.status, 201, "a message without an image is not affected by the cap");
});
