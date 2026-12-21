// Cross-user privacy check: can user B see or change user A's data?
//
// Run with: npm run test:integration
// Needs: .env.local with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, the live Supabase project
// with all migrations applied, and "Confirm email" switched OFF (otherwise sign-up returns no session and the
// run stops in before() with a clear message). Run it alone: the tests share state and depend on file order.
//
// Each run signs up two throwaway users (att-*@mailinator.com) and leaves them behind: the publishable key cannot
// delete users, and ai_usage rows are insert-only by design. Delete the users in Supabase (Authentication > Users)
// now and then. The PRDs and settings the run creates are removed at the end.
//
// How PostgREST says "no":
//  - SELECT / UPDATE / DELETE on rows you cannot see: 200 with an empty list (they look like they do not exist).
//  - INSERT or UPDATE that breaks a row-level-security policy: 403, code 42501.
//  - INSERT that points at a parent you do not own (composite foreign key): 409, code 23503.
//  - Signed out (anon has no table privileges): 401 or 403, code 42501.
// Empty-list checks go through list(), which first demands a 200, so an unrelated error cannot pass as "nothing
// found". Each denial is paired with a check that the data is intact, and A can read and change their own data
// (positive controls), so a test cannot pass just because nothing was ever there.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { DAILY_REPLY_CAP } from "../../src/lib/limits.ts";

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
  assert.ok(
    body.access_token,
    `sign-up returned no session (${res.status} ${body.error_code ?? ""}). Is "Confirm email" off, and is the sign-up rate limit reached?`,
  );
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

/** The rows of a successful response. Anything but a 200 with a list fails the test, so errors cannot read as "empty". */
async function list(res) {
  const body = await res.json().catch(() => null);
  assert.equal(res.status, 200, `expected 200, got ${res.status}: ${JSON.stringify(body)}`);
  assert.ok(Array.isArray(body), `expected a list, got ${JSON.stringify(body)}`);
  return body;
}

/** Asserts an exact refusal: HTTP status plus PostgREST/Postgres error code. */
async function refused(res, statuses, code) {
  const body = await res.json().catch(() => ({}));
  assert.ok(statuses.includes(res.status), `expected status ${statuses.join("/")}, got ${res.status}: ${JSON.stringify(body)}`);
  assert.equal(body.code, code, `expected error code ${code}, got ${JSON.stringify(body)}`);
}

const RLS = "42501";

/**
 * A write that must change nothing. Two outcomes count, and which one you get depends on the project: no
 * privilege at all for the role (403, 42501: the explicit-grants migration) or privilege but no matching row
 * policy (200 with an empty list: a project that still has the old broad default grants). Either way the
 * caller must then check that the row survived, so a wrongly allowed write cannot pass as "no effect".
 */
async function noEffect(res) {
  const body = await res.json().catch(() => null);
  if (res.status === 200) {
    assert.ok(Array.isArray(body), `expected a list, got ${JSON.stringify(body)}`);
    assert.equal(body.length, 0, `write changed rows: ${JSON.stringify(body)}`);
  } else {
    assert.equal(res.status, 403, `expected 200 (no rows) or 403, got ${res.status}: ${JSON.stringify(body)}`);
    assert.equal(body?.code, RLS, `expected error code ${RLS}, got ${JSON.stringify(body)}`);
  }
}
const FK = "23503";

let A, B, prdA, versionA, messageA, prdB, versionB, startDay;

const utcDay = () => new Date().toISOString().slice(0, 10);

before(async () => {
  startDay = utcDay();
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
  // Deleting a PRD cascades to its versions and messages. Each cleanup is checked, so a silent failure shows up.
  if (A && prdA) assert.equal((await list(await rest(A, `prds?id=eq.${prdA}`, { method: "DELETE" }))).length, 1, "A's PRD deleted");
  if (A) await list(await rest(A, `user_settings?user_id=eq.${A.id}`, { method: "DELETE" }));
  // B may own up to 50 PRDs after the limit test below, so delete all of B's by owner.
  if (B && prdB) assert.ok((await list(await rest(B, `prds?user_id=eq.${B.id}`, { method: "DELETE" }))).length >= 1, "B's PRDs deleted");
});

// ---- positive controls: the data exists and its owner can read and change it ----

test("control: A can read all of A's own rows", async () => {
  assert.equal((await list(await rest(A, `prds?id=eq.${prdA}`))).length, 1);
  assert.equal((await list(await rest(A, `prd_versions?id=eq.${versionA}`))).length, 1);
  assert.equal((await list(await rest(A, `messages?id=eq.${messageA}`))).length, 1);
  assert.equal((await list(await rest(A, "user_settings"))).length, 1);
  assert.equal((await list(await rest(A, "ai_usage"))).length, 1);
});

test("control: A can change and delete A's own data", async () => {
  const renamed = await list(await rest(A, `prds?id=eq.${prdA}`, { method: "PATCH", body: json({ title: "A's secret PRD (renamed)" }) }));
  assert.equal(renamed.length, 1, "A updates own PRD");
  const settings = await list(await rest(A, `user_settings?user_id=eq.${A.id}`, { method: "PATCH", body: json({ custom_rubric: "A's secret rubric 2" }) }));
  assert.equal(settings.length, 1, "A updates own settings");

  const extra = await rest(A, "prds", { method: "POST", body: json({ title: "A's throwaway PRD" }) });
  assert.equal(extra.status, 201);
  const extraId = (await extra.json())[0].id;
  assert.equal((await list(await rest(A, `prds?id=eq.${extraId}`, { method: "DELETE" }))).length, 1, "A deletes own PRD");
});

// ---- reading ----

test("B cannot read A's PRD, version, message, settings or usage, by id or in a full listing", async () => {
  for (const [table, id] of [["prds", prdA], ["prd_versions", versionA], ["messages", messageA]]) {
    assert.equal((await list(await rest(B, `${table}?id=eq.${id}`))).length, 0, `${table} by id`);
    const all = await list(await rest(B, `${table}?select=id`));
    assert.ok(!all.some((r) => r.id === id), `${table} listing`);
  }
  assert.equal((await list(await rest(B, `prds?user_id=eq.${A.id}`))).length, 0, "filtering by A's user id");
  assert.equal((await list(await rest(B, `messages?prd_id=eq.${prdA}`))).length, 0, "messages by A's prd id");
  assert.equal((await list(await rest(B, `user_settings?user_id=eq.${A.id}`))).length, 0, "A's settings");
  assert.equal((await list(await rest(B, `ai_usage?user_id=eq.${A.id}`))).length, 0, "A's usage");
});

test("B sees only B's own rows, in every table and through embedded relations", async () => {
  for (const table of ["prds", "prd_versions", "messages", "user_settings", "ai_usage"]) {
    const mine = await list(await rest(B, `${table}?select=user_id`));
    assert.ok(mine.every((r) => r.user_id === B.id), `${table} listing holds only B's rows`);
  }
  // Embedding related tables must not pull A's rows in through a join.
  const embedded = await list(await rest(B, "prds?select=id,user_id,prd_versions(id,user_id),messages(id,user_id)"));
  assert.ok(embedded.length >= 1 && embedded.every((p) => p.user_id === B.id));
  assert.ok(embedded.every((p) => p.prd_versions.every((v) => v.user_id === B.id) && p.messages.every((m) => m.user_id === B.id)));
});

test("signed-out requests are refused on every table", async () => {
  for (const table of ["prds", "prd_versions", "messages", "user_settings", "ai_usage"]) {
    await refused(await rest(null, table), [401, 403], RLS);
  }
  await refused(await rest(null, "prds", { method: "POST", body: json({ title: "anon", user_id: A.id }) }), [401, 403], RLS);
});

test("a garbage session token is refused", async () => {
  const res = await rest({ token: "not.a.real.jwt" }, "prds");
  assert.equal(res.status, 401);
});

// ---- writing as B ----

test("B cannot insert a PRD claiming A's user_id", async () => {
  await refused(await rest(B, "prds", { method: "POST", body: json({ title: "forged", user_id: A.id }) }), [403], RLS);
});

test("B cannot add a version or message to A's PRD, even with B's own user_id (composite foreign key)", async () => {
  await refused(await rest(B, "prd_versions", { method: "POST", body: json({ prd_id: prdA, version_number: 2, content: "injected" }) }), [409], FK);
  await refused(
    await rest(B, "messages", { method: "POST", body: json({ prd_id: prdA, version_id: versionA, role: "user", content: "injected" }) }),
    [409],
    FK,
  );
  assert.equal((await list(await rest(A, `prd_versions?prd_id=eq.${prdA}`))).length, 1, "A still has one version");
  assert.equal((await list(await rest(A, `messages?prd_id=eq.${prdA}`))).length, 1, "A still has one message");
});

test("B cannot point a message in B's own PRD at A's version", async () => {
  await refused(
    await rest(B, "messages", { method: "POST", body: json({ prd_id: prdB, version_id: versionA, role: "user", content: "cross-link" }) }),
    [409],
    FK,
  );
});

test("B cannot insert rows claiming A's user_id, in any table, including under B's own PRD", async () => {
  const attempts = [
    ["prd_versions", { prd_id: prdB, version_number: 2, content: "x", user_id: A.id }],
    ["messages", { prd_id: prdB, version_id: versionB, role: "user", content: "x", user_id: A.id }],
    ["user_settings", { user_id: A.id, default_persona: "cto" }],
    ["ai_usage", { user_id: A.id, model: "forged" }],
  ];
  for (const [table, body] of attempts) {
    // With A's user_id the row fails the policy before the foreign key is even looked at.
    await refused(await rest(B, table, { method: "POST", body: json(body) }), [403], RLS);
  }
  // Same for an upsert that tries to merge into A's settings row.
  await refused(
    await rest(B, "user_settings", {
      method: "POST",
      headers: { prefer: "return=representation,resolution=merge-duplicates" },
      body: json({ user_id: A.id, custom_rubric: "hijacked" }),
    }),
    [403],
    RLS,
  );
  assert.equal((await list(await rest(A, "user_settings")))[0]?.custom_rubric, "A's secret rubric 2");
  assert.equal((await list(await rest(A, "ai_usage"))).length, 1, "A's usage unchanged");
});

test("B cannot hand B's own row to A, or take A's row, by editing user_id", async () => {
  await refused(await rest(B, `prds?id=eq.${prdB}`, { method: "PATCH", body: json({ user_id: A.id }) }), [403], RLS);
  assert.equal((await list(await rest(B, `prds?id=eq.${prdB}&select=user_id`)))[0]?.user_id, B.id, "B's PRD is still B's");
  const takeover = await list(await rest(B, `prds?id=eq.${prdA}`, { method: "PATCH", body: json({ user_id: B.id }) }));
  assert.equal(takeover.length, 0, "A's PRD is not even visible to B's update");
  assert.equal((await list(await rest(A, `prds?id=eq.${prdA}&select=user_id`)))[0]?.user_id, A.id, "A's PRD is still A's");
});

test("B cannot update or delete A's rows, and they are still intact afterwards", async () => {
  assert.equal((await list(await rest(B, `prds?id=eq.${prdA}`, { method: "PATCH", body: json({ title: "hacked" }) }))).length, 0, "PRD update");
  assert.equal((await list(await rest(B, `prds?id=eq.${prdA}`, { method: "DELETE" }))).length, 0, "PRD delete");
  for (const [table, id] of [["prd_versions", versionA], ["messages", messageA]]) {
    assert.equal((await list(await rest(B, `${table}?id=eq.${id}`, { method: "DELETE" }))).length, 0, `${table} delete`);
  }
  const settings = await list(await rest(B, `user_settings?user_id=eq.${A.id}`, { method: "PATCH", body: json({ custom_rubric: "hacked" }) }));
  assert.equal(settings.length, 0, "settings update");
  assert.equal((await list(await rest(B, `user_settings?user_id=eq.${A.id}`, { method: "DELETE" }))).length, 0, "settings delete");

  assert.equal((await list(await rest(A, `prds?id=eq.${prdA}`)))[0]?.title, "A's secret PRD (renamed)");
  assert.equal((await list(await rest(A, `prd_versions?id=eq.${versionA}`))).length, 1);
  assert.equal((await list(await rest(A, `messages?id=eq.${messageA}`))).length, 1);
  assert.equal((await list(await rest(A, "user_settings")))[0]?.custom_rubric, "A's secret rubric 2");
});

// ---- immutability and usage, as the owner ----

test("A cannot edit versions or messages once saved (no update policy)", async () => {
  await noEffect(await rest(A, `prd_versions?id=eq.${versionA}`, { method: "PATCH", body: json({ content: "rewritten" }) }));
  await noEffect(await rest(A, `messages?id=eq.${messageA}`, { method: "PATCH", body: json({ content: "rewritten" }) }));
  assert.equal((await list(await rest(A, `prd_versions?id=eq.${versionA}`)))[0]?.content, "A's secret text");
  assert.equal((await list(await rest(A, `messages?id=eq.${messageA}`)))[0]?.content, "A's secret review");
});

test("A cannot erase or edit their own usage (insert-only table), so deleting a PRD cannot reset the daily cap", async () => {
  await noEffect(await rest(A, `ai_usage?user_id=eq.${A.id}`, { method: "DELETE" }));
  await noEffect(await rest(A, `ai_usage?user_id=eq.${A.id}`, { method: "PATCH", body: json({ model: "edited" }) }));
  const usage = await list(await rest(A, "ai_usage"));
  assert.equal(usage.length, 1, "usage row survived");
  assert.equal(usage[0].model, "iso-test");
});

// ---- the daily cap ----

test("the reservation function refuses signed-out callers", async () => {
  await refused(await rest(null, "rpc/reserve_ai_reply", { method: "POST", body: json({ reply_model: "anon" }) }), [401, 403], RLS);
});

test("the daily cap holds under parallel requests", async () => {
  // A used 1 reservation in before(). Fire more at once than are left; the SQL lock must stop the total at the cap.
  const left = DAILY_REPLY_CAP - 1;
  const burst = left + 5;
  const results = await Promise.all(
    Array.from({ length: burst }, async () => {
      const res = await rest(A, "rpc/reserve_ai_reply", { method: "POST", body: json({ reply_model: "iso-test" }) });
      assert.equal(res.status, 200, `reservation call failed with ${res.status}`);
      return res.json();
    }),
  );
  assert.deepEqual(
    [results.filter((r) => r === true).length, results.filter((r) => r === false).length],
    [left, 5],
    "exactly the remaining reservations are granted and the rest are explicitly refused",
  );
  assert.equal((await list(await rest(A, "ai_usage"))).length, DAILY_REPLY_CAP, "usage rows equal the cap");
  assert.equal(utcDay(), startDay, "the run crossed midnight UTC, which resets the cap mid-test: run it again");

  // B's allowance is unaffected by A's usage.
  const b = await rest(B, "rpc/reserve_ai_reply", { method: "POST", body: json({ reply_model: "iso-test" }) });
  assert.equal(await b.json(), true);
});

// ---- limits that must hold even when the app is bypassed (direct API calls with the user's own token) ----
// These need migration 20261219000000_db_limits.sql.

test("a user message over 4,000 characters is refused by the database, an assistant reply that long is not", async () => {
  const long = "x".repeat(4001);
  await refused(await rest(B, "messages", { method: "POST", body: json({ prd_id: prdB, version_id: versionB, role: "user", content: long }) }), [400], "23514");
  const ok = await rest(B, "messages", { method: "POST", body: json({ prd_id: prdB, version_id: versionB, role: "assistant", persona: "cto", content: long }) });
  assert.equal(ok.status, 201, "assistant replies may be longer than a user message");
  const exact = await rest(B, "messages", { method: "POST", body: json({ prd_id: prdB, version_id: versionB, role: "user", content: "y".repeat(4000) }) });
  assert.equal(exact.status, 201, "exactly 4,000 characters is allowed");
});

// Needs migration 20261222000000_message_cost.sql.
test("a reply's cost is stored as a number, can be zero, and a negative cost is refused by the database", async () => {
  const base = { prd_id: prdB, version_id: versionB, role: "assistant", persona: "cto", content: "cost check" };
  const ok = await rest(B, "messages", { method: "POST", body: json({ ...base, cost_usd: 0.000152 }) });
  assert.equal(ok.status, 201, await ok.clone().text());
  const [row] = await ok.json();
  assert.equal(typeof row.cost_usd, "number", "the API returns the cost as a number, not a string");
  assert.equal(row.cost_usd, 0.000152);
  const zero = await rest(B, "messages", { method: "POST", body: json({ ...base, cost_usd: 0 }) });
  assert.equal(zero.status, 201, "a reported cost of 0 is allowed");
  const none = await rest(B, "messages", { method: "POST", body: json(base) });
  assert.equal((await none.json())[0].cost_usd, null, "no cost reported stays null");
  await refused(await rest(B, "messages", { method: "POST", body: json({ ...base, cost_usd: -0.01 }) }), [400], "23514");
});

test("a user cannot hold more than 50 PRDs, even by calling the API directly and in parallel", async () => {
  const have = (await list(await rest(B, "prds?select=id"))).length;
  const burst = 50 - have + 10; // 10 more than fit, sent at once
  const results = await Promise.all(Array.from({ length: burst }, () => rest(B, "prds", { method: "POST", body: json({ title: "bulk" }) })));
  const created = results.filter((r) => r.status === 201).length;
  const refusedCount = results.filter((r) => r.status === 400).length;
  assert.equal(created, 50 - have, "exactly the PRDs that fit were created");
  assert.equal(refusedCount, 10, "the rest were refused with a 400");
  assert.equal((await list(await rest(B, "prds?select=id"))).length, 50, "B holds exactly 50");
});
