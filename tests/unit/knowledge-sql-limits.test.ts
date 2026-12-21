import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CHUNK_MAX_CHARS,
  DAILY_DOC_UPLOADS,
  MAX_CHUNKS_PER_USER,
  MAX_CONTEXT_CHUNKS,
  MAX_DOCS_PER_USER,
  MAX_DOC_CHARS,
  MAX_DOC_TITLE_CHARS,
  MIN_DOC_CHARS,
} from "../../src/lib/limits.ts";
import { EMBEDDING_DIMENSIONS } from "../../src/lib/embedding-format.ts";

// The database enforces these limits even when the app is bypassed; limits.ts only drives messages. They must agree.
const sql = readFileSync(new URL("../../supabase/migrations/20261221000000_knowledge.sql", import.meta.url), "utf8");
const num = (re: RegExp) => {
  const m = sql.match(re);
  assert.ok(m, `not found in the migration: ${re}`);
  return m.slice(1).map(Number);
};

test("documents per user in SQL equals MAX_DOCS_PER_USER", () => {
  assert.deepEqual(num(/max_docs\s+constant integer := (\d+)/), [MAX_DOCS_PER_USER]);
});
test("chunks per user in SQL equals MAX_CHUNKS_PER_USER", () => {
  assert.deepEqual(num(/max_chunks\s+constant integer := (\d+)/), [MAX_CHUNKS_PER_USER]);
});
test("daily uploads in SQL equals DAILY_DOC_UPLOADS", () => {
  assert.deepEqual(num(/daily_cap\s+constant integer := (\d+)/), [DAILY_DOC_UPLOADS]);
});
test("title, document size and chunk size checks equal the constants", () => {
  assert.deepEqual(num(/char_length\(title\) between 1 and (\d+)/), [MAX_DOC_TITLE_CHARS]);
  assert.deepEqual(num(/char_count between (\d+) and (\d+)/), [MIN_DOC_CHARS, MAX_DOC_CHARS]);
  assert.deepEqual(num(/char_length\(content\) between 1 and (\d+)/), [CHUNK_MAX_CHARS]);
});
test("the sources array is capped at MAX_CONTEXT_CHUNKS", () => {
  assert.deepEqual(num(/cardinality\(sources\) <= (\d+)/), [MAX_CONTEXT_CHUNKS]);
});
test("the vector column has the embedding model's size", () => {
  assert.deepEqual(num(/embedding\s+extensions\.vector\((\d+)\)/), [EMBEDDING_DIMENSIONS]);
});
test("the search function runs as the caller, has an empty search path and caps match_count", () => {
  const fn = sql.slice(sql.indexOf("function public.match_knowledge_chunks"));
  assert.match(fn, /security invoker/);
  assert.match(fn, /set search_path = ''/);
  assert.match(fn, /limit least\(/);
  assert.match(fn, /operator\(extensions\.<=>\)/, "the distance operator must be schema-qualified");
});
test("nothing is granted to anon and the new functions are not executable by public", () => {
  assert.match(sql, /revoke all on public\.knowledge_docs, public\.knowledge_chunks, public\.knowledge_upload_usage from anon/);
  assert.match(sql, /revoke all on function public\.reserve_doc_upload\(\) from public, anon/);
  assert.match(sql, /revoke all on function public\.match_knowledge_chunks\(extensions\.vector, integer\) from public, anon/);
});
