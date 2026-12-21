import { test } from "node:test";
import assert from "node:assert/strict";
import { knowledgeDocSchema } from "../../src/lib/knowledge-schema.ts";
import { MAX_DOC_CHARS, MAX_DOC_TITLE_CHARS, MIN_DOC_CHARS } from "../../src/lib/limits.ts";

const text = (n: number) => "a".repeat(n);
const ok = (title: string, content: string) => knowledgeDocSchema.safeParse({ title, content });
const message = (title: string, content: string) => {
  const r = ok(title, content);
  assert.equal(r.success, false);
  return r.success ? "" : r.error.issues[0].message;
};

test("title and text are trimmed", () => {
  const r = ok("  Billing notes  ", `  ${text(MIN_DOC_CHARS)}  `);
  assert.ok(r.success);
  assert.equal(r.data.title, "Billing notes");
  assert.equal(r.data.content, text(MIN_DOC_CHARS));
});

test("an empty title is refused with a readable message", () => {
  assert.match(message("   ", text(100)), /title/i);
});

test("a title of exactly the limit passes and one more fails", () => {
  assert.ok(ok("t".repeat(MAX_DOC_TITLE_CHARS), text(100)).success);
  assert.match(message("t".repeat(MAX_DOC_TITLE_CHARS + 1), text(100)), new RegExp(String(MAX_DOC_TITLE_CHARS)));
});

test("a text under the minimum is refused and says how many characters are needed", () => {
  assert.match(message("Doc", text(MIN_DOC_CHARS - 1)), new RegExp(String(MIN_DOC_CHARS)));
  assert.ok(ok("Doc", text(MIN_DOC_CHARS)).success);
});

test("a text over the limit is refused and says by how much", () => {
  assert.ok(ok("Doc", text(MAX_DOC_CHARS)).success);
  assert.match(message("Doc", text(MAX_DOC_CHARS + 1234)), /1,234/);
});
