import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IMAGE_MIME_TYPES, MAX_IMAGES_PER_USER, MAX_IMAGE_BYTES } from "../../src/lib/limits.ts";

// The database enforces these even when the app is bypassed; limits.ts only drives messages. They must agree.
const sql = readFileSync(new URL("../../supabase/migrations/20261222010000_message_images.sql", import.meta.url), "utf8");
const num = (re: RegExp) => {
  const m = sql.match(re);
  assert.ok(m, `not found in the migration: ${re}`);
  return m.slice(1).map(Number);
};

test("images per user in SQL equals MAX_IMAGES_PER_USER", () => {
  assert.deepEqual(num(/max_images\s+constant integer := (\d+)/), [MAX_IMAGES_PER_USER]);
});

test("the bucket is private, with the same size limit and mime types as limits.ts", () => {
  assert.match(sql, /'message-images'[\s\S]*?false/, "public must be false");
  assert.deepEqual(num(/file_size_limit[\s\S]*?(\d+)\s*\*\s*1024\s*\*\s*1024/).map((n) => n * 1024 * 1024), [MAX_IMAGE_BYTES]);
  const list = sql.match(/allowed_mime_types[\s\S]*?array\[([^\]]+)\]/i) ?? sql.match(/array\[('image\/[^\]]+)\]/i);
  assert.ok(list, "allowed mime types not found");
  const types = [...list[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(types, [...IMAGE_MIME_TYPES].sort());
});

test("storage policies are for authenticated only, scoped by bucket and owner folder, with no update policy", () => {
  const policies = [...sql.matchAll(/create policy[\s\S]*?;/gi)].map((m) => m[0]).filter((p) => p.includes("storage.objects"));
  assert.equal(policies.length, 3, "select, insert and delete");
  for (const p of policies) {
    assert.match(p, /to authenticated/i);
    assert.match(p, /bucket_id = 'message-images'/);
    assert.match(p, /\(storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/);
    assert.doesNotMatch(p, /for update/i);
  }
  assert.doesNotMatch(sql, /to anon|to public/i);
});

test("messages gets image_path and image_mime with the both-or-neither, mime, role, owner-folder and length checks", () => {
  assert.match(sql, /add column image_path text/i);
  assert.match(sql, /add column image_mime text/i);
  assert.match(sql, /\(image_path is null\) = \(image_mime is null\)/i);
  assert.match(sql, /image_mime in \('image\/png', 'image\/jpeg', 'image\/webp'\)/i);
  assert.match(sql, /image_path is null or role = 'user'/i);
  assert.match(sql, /split_part\(image_path, '\/', 1\) = user_id::text/i);
  assert.deepEqual(num(/char_length\(image_path\) <= (\d+)/), [200]);
});

test("the limit trigger function is revoked from public, anon and authenticated", () => {
  assert.match(sql, /revoke execute on function public\.enforce_image_limit\(\) from public, anon, authenticated/i);
  assert.match(sql, /security invoker/i);
  assert.match(sql, /set search_path = ''/i);
});

test("an existing bucket with the same name is made private and limited too, not silently kept", () => {
  assert.match(sql, /on conflict \(id\) do update set[\s\S]*?public = false/i);
  assert.match(sql, /do update set[\s\S]*?file_size_limit = excluded\.file_size_limit/i);
});

test("image_path must have the exact shape <uuid>/<uuid>/<uuid>.<ext>, and the extension must match image_mime", () => {
  assert.match(sql, /image_path ~ '\^\[0-9a-f-\]\{36\}\/\[0-9a-f-\]\{36\}\/\[0-9a-f-\]\{36\}\\\.\(png\|jpg\|webp\)\$'/i);
  assert.match(sql, /image_mime = 'image\/png' and image_path ~ '\\\.png\$'/i);
  assert.match(sql, /image_mime = 'image\/jpeg' and image_path ~ '\\\.jpg\$'/i);
  assert.match(sql, /image_mime = 'image\/webp' and image_path ~ '\\\.webp\$'/i);
});
