// Cross-user privacy check: can user B see or change user A's data?
// Run with: npm run test:integration   (reads .env.local; talks to the live Supabase project)
// Each run signs up two throwaway users (att-*@mailinator.com). They cannot be deleted with the publishable key,
// so delete them in Supabase (Authentication > Users) when convenient. Their PRDs are deleted at the end.
//
// How to read the results: PostgREST answers a row-level-security denial in one of three ways.
//  - SELECT / UPDATE / DELETE on rows you cannot see: 200 with an empty list (the rows look like they do not exist).
//  - INSERT that breaks a policy: 403.  INSERT that breaks a foreign key: 409.
// Every "B cannot" test is paired with a check that the data is still intact, and A can read all of it
// (positive controls), so a test cannot pass just because nothing was ever there.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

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
  assert.ok(body.access_token, `sign-up failed: ${res.status} ${body.error_code ?? ""}`);
  return { token: body.access_token, id: body.user.id };
}

/** `user` null = signed out (publishable key only). */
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

const json = (obj) => JSON.stringify(obj);
const rows = async (res) => {
  const body = await res.json().catch(() => null);
  return Array.isArray(body) ? body : [];
};

let A, B, prdA, versionA, messageA, prdB, versionB;

before(async () => {
  A = await signUp();
  B = await signUp();

  const p = await rest(A, "prds", { method: "POST", body: json({ title: "A's secret PRD" }) });
  assert.equal(p.status, 201, "A creates a PRD");
  prdA = (await p.json())[0].id;

  const v = await rest(A, "prd_versions", { method: "POST", body: json({ prd_id: prdA, version_number: 1, content: "A's secret text" }) });
  assert.equal(v.status, 201, "A creates a version");
  versionA = (await v.json())[0].id;

  const m = await rest(A, "messages", {
    method: "POST",
    body: json({ prd_id: prdA, version_id: versionA, role: "assistant", persona: "cto", content: "A's secret review" }),
  });
  assert.equal(m.status, 201, "A creates a message");
  messageA = (await m.json())[0].id;

  const s = await rest(A, "user_settings", { method: "POST", body: json({ default_persona: "engineer", custom_rubric: "A's secret rubric" }) });
  assert.equal(s.status, 201, "A creates settings");

  const r = await rest(A, "rpc/reserve_ai_reply", { method: "POST", body: json({ reply_model: "iso-test" }) });
  assert.equal(await r.json(), true, "A reserves one AI reply");

  const pb = await rest(B, "prds", { method: "POST", body: json({ title: "B's own PRD" }) });
  assert.equal(pb.status, 201, "B creates a PRD");
  prdB = (await pb.json())[0].id;
  const vb = await rest(B, "prd_versions", { method: "POST", body: json({ prd_id: prdB, version_number: 1, content: "B's text" }) });
  assert.equal(vb.status, 201);
  versionB = (await vb.json())[0].id;
});

after(async () => {
  // Deleting a PRD cascades to its versions and messages.
  if (A && prdA) await rest(A, `prds?id=eq.${prdA}`, { method: "DELETE" });
  if (B && prdB) await rest(B, `prds?id=eq.${prdB}`, { method: "DELETE" });
});

// ---- positive controls: the data exists and its owner can read it ----

test("control: A can read all of A's own rows", async () => {
  assert.equal((await rows(await rest(A, `prds?id=eq.${prdA}`))).length, 1);
  assert.equal((await rows(await rest(A, `prd_versions?id=eq.${versionA}`))).length, 1);
  assert.equal((await rows(await rest(A, `messages?id=eq.${messageA}`))).length, 1);
  assert.equal((await rows(await rest(A, "user_settings"))).length, 1);
  assert.equal((await rows(await rest(A, "ai_usage"))).length, 1);
});

// ---- reading ----

test("B cannot read A's PRD, version, message, settings or usage, by id or in a full listing", async () => {
  for (const [table, id] of [["prds", prdA], ["prd_versions", versionA], ["messages", messageA]]) {
    assert.equal((await rows(await rest(B, `${table}?id=eq.${id}`))).length, 0, `${table} by id`);
    const all = await rows(await rest(B, `${table}?select=id`));
    assert.ok(!all.some((r) => r.id === id), `${table} listing`);
  }
  assert.equal((await rows(await rest(B, `prds?user_id=eq.${A.id}`))).length, 0, "filtering by A's user id");
  assert.equal((await rows(await rest(B, `messages?prd_id=eq.${prdA}`))).length, 0, "messages by A's prd id");
  assert.equal((await rows(await rest(B, `user_settings?user_id=eq.${A.id}`))).length, 0, "A's settings");
  assert.equal((await rows(await rest(B, `ai_usage?user_id=eq.${A.id}`))).length, 0, "A's usage");
});

test("B sees only B's own rows in a full listing", async () => {
  const mine = await rows(await rest(B, "prds?select=id,user_id"));
  assert.ok(mine.length >= 1 && mine.every((r) => r.user_id === B.id));
});

test("signed-out requests read nothing and write nothing", async () => {
  for (const table of ["prds", "prd_versions", "messages", "user_settings", "ai_usage"]) {
    const res = await rest(null, table);
    assert.ok(res.status === 401 || res.status === 403 || (await rows(res)).length === 0, `${table} readable while signed out (${res.status})`);
  }
  const ins = await rest(null, "prds", { method: "POST", body: json({ title: "anon", user_id: A.id }) });
  assert.ok(ins.status === 401 || ins.status === 403, `signed-out insert refused (${ins.status})`);
});

// ---- writing as B ----

test("B cannot insert a PRD claiming A's user_id", async () => {
  const res = await rest(B, "prds", { method: "POST", body: json({ title: "forged", user_id: A.id }) });
  assert.equal(res.status, 403);
});

test("B cannot add a version or message to A's PRD, even with B's own user_id (composite foreign key)", async () => {
  const v = await rest(B, "prd_versions", { method: "POST", body: json({ prd_id: prdA, version_number: 2, content: "injected" }) });
  assert.ok(v.status === 409 || v.status === 403, `version refused (${v.status})`);
  const m = await rest(B, "messages", {
    method: "POST",
    body: json({ prd_id: prdA, version_id: versionA, role: "user", content: "injected" }),
  });
  assert.ok(m.status === 409 || m.status === 403, `message refused (${m.status})`);
});

test("B cannot point a message in B's own PRD at A's version", async () => {
  const m = await rest(B, "messages", {
    method: "POST",
    body: json({ prd_id: prdB, version_id: versionA, role: "user", content: "cross-link" }),
  });
  assert.ok(m.status === 409 || m.status === 403, `message refused (${m.status})`);
});

test("B cannot insert versions, messages, settings or usage claiming A's user_id", async () => {
  const attempts = [
    ["prd_versions", { prd_id: prdB, version_number: 2, content: "x", user_id: A.id }],
    ["messages", { prd_id: prdB, version_id: versionB, role: "user", content: "x", user_id: A.id }],
    ["user_settings", { user_id: A.id, default_persona: "cto" }],
    ["ai_usage", { user_id: A.id, model: "forged" }],
  ];
  for (const [table, body] of attempts) {
    const res = await rest(B, table, { method: "POST", body: json(body) });
    assert.ok(res.status === 403 || res.status === 409, `${table} insert as A refused (${res.status})`);
  }
});

test("B cannot update or delete A's rows, and they are still intact afterwards", async () => {
  const upd = await rest(B, `prds?id=eq.${prdA}`, { method: "PATCH", body: json({ title: "hacked" }) });
  assert.equal((await rows(upd)).length, 0, "update touched no rows");
  const del = await rest(B, `prds?id=eq.${prdA}`, { method: "DELETE" });
  assert.equal((await rows(del)).length, 0, "delete touched no rows");
  for (const [table, id] of [["prd_versions", versionA], ["messages", messageA]]) {
    assert.equal((await rows(await rest(B, `${table}?id=eq.${id}`, { method: "DELETE" }))).length, 0, `${table} delete`);
  }
  const settings = await rest(B, `user_settings?user_id=eq.${A.id}`, { method: "PATCH", body: json({ custom_rubric: "hacked" }) });
  assert.equal((await rows(settings)).length, 0, "settings update touched no rows");

  const after_ = await rows(await rest(A, `prds?id=eq.${prdA}`));
  assert.equal(after_[0]?.title, "A's secret PRD");
  assert.equal((await rows(await rest(A, `prd_versions?id=eq.${versionA}`))).length, 1);
  assert.equal((await rows(await rest(A, `messages?id=eq.${messageA}`))).length, 1);
  assert.equal((await rows(await rest(A, "user_settings")))[0]?.custom_rubric, "A's secret rubric");
});

// ---- immutability and usage, as the owner ----

test("A cannot edit versions or messages once saved (no update policy)", async () => {
  const v = await rest(A, `prd_versions?id=eq.${versionA}`, { method: "PATCH", body: json({ content: "rewritten" }) });
  assert.equal((await rows(v)).length, 0);
  const m = await rest(A, `messages?id=eq.${messageA}`, { method: "PATCH", body: json({ content: "rewritten" }) });
  assert.equal((await rows(m)).length, 0);
  assert.equal((await rows(await rest(A, `prd_versions?id=eq.${versionA}`)))[0]?.content, "A's secret text");
});

test("A cannot erase their own usage (insert-only table), so deleting a PRD cannot reset the daily cap", async () => {
  const del = await rest(A, "ai_usage", { method: "DELETE" });
  assert.equal((await rows(del)).length, 0);
  const upd = await rest(A, "ai_usage", { method: "PATCH", body: json({ model: "edited" }) });
  assert.equal((await rows(upd)).length, 0);
  assert.equal((await rows(await rest(A, "ai_usage"))).length, 1, "usage row survived");
});

test("the reservation function refuses signed-out callers", async () => {
  const anon = await rest(null, "rpc/reserve_ai_reply", { method: "POST", body: json({ reply_model: "anon" }) });
  assert.ok(anon.status === 401 || anon.status === 403 || anon.status === 404, `anonymous call refused (${anon.status})`);
});

test("the daily cap holds under parallel requests: of 45 simultaneous reservations at most 40 succeed in total", async () => {
  // A already used 1 reservation in before(). Fire 45 at once; the SQL lock must still stop the total at 40.
  const results = await Promise.all(
    Array.from({ length: 45 }, () => rest(A, "rpc/reserve_ai_reply", { method: "POST", body: json({ reply_model: "iso-test" }) }).then((r) => r.json())),
  );
  const granted = results.filter((r) => r === true).length;
  assert.equal(granted, 39, `expected 39 more grants (40 total), got ${granted}`);
  assert.equal((await rows(await rest(A, "ai_usage"))).length, 40);
  // and B's allowance is unaffected by A's usage
  const b = await rest(B, "rpc/reserve_ai_reply", { method: "POST", body: json({ reply_model: "iso-test" }) });
  assert.equal(await b.json(), true);
});
