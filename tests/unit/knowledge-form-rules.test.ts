import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_DOC_CHARS, MIN_DOC_CHARS } from "../../src/lib/limits.ts";
import { addDocumentState } from "../../src/lib/knowledge-form-rules.ts";

const text = (n: number) => "a".repeat(n);

test("nothing yet: disabled, and the hint says to paste or upload", () => {
  const s = addDocumentState("", "");
  assert.equal(s.canAdd, false);
  assert.match(s.hint, /paste|upload/i);
});

test("text but no title: disabled, hint asks for a title", () => {
  const s = addDocumentState("   ", text(MIN_DOC_CHARS));
  assert.equal(s.canAdd, false);
  assert.match(s.hint, /title/i);
});

test("a title but too little text: disabled, hint says how many characters are missing", () => {
  const s = addDocumentState("Billing", text(MIN_DOC_CHARS - 1));
  assert.equal(s.canAdd, false);
  assert.match(s.hint, /1 more character/);
});

test("exactly the minimum counts (spaces around the text do not)", () => {
  assert.equal(addDocumentState("Billing", text(MIN_DOC_CHARS)).canAdd, true);
  assert.equal(addDocumentState("Billing", `   ${text(MIN_DOC_CHARS - 1)}   `).canAdd, false);
});

test("over the limit: disabled, hint says by how much", () => {
  const s = addDocumentState("Billing", text(MAX_DOC_CHARS + 5));
  assert.equal(s.canAdd, false);
  assert.match(s.hint, /5 characters over/);
  assert.equal(addDocumentState("Billing", text(MAX_DOC_CHARS)).canAdd, true);
});

test("ready: enabled, with no hint", () => {
  const s = addDocumentState("Billing", text(500));
  assert.deepEqual(s, { canAdd: true, hint: "" });
});

import { suggestDocTitle } from "../../src/lib/knowledge-form-rules.ts";

test("suggestDocTitle: the first non-empty line, without Markdown heading marks or bullets, cut to the limit", () => {
  assert.equal(suggestDocTitle("\n\n# Parcelo billing architecture\nbody", 120), "Parcelo billing architecture");
  assert.equal(suggestDocTitle("### Deep heading ###\nx", 120), "Deep heading");
  assert.equal(suggestDocTitle("- a bullet first\nx", 120), "a bullet first");
  assert.equal(suggestDocTitle("Plain first line\nx", 120), "Plain first line");
  assert.equal(suggestDocTitle("   \n  ", 120), "");
  assert.equal(suggestDocTitle("x".repeat(300), 120).length, 120);
});
