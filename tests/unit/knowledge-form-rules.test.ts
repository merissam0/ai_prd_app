import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_DOC_CHARS, MIN_DOC_CHARS } from "../../src/lib/limits.ts";
import { addDocumentState, serverLength, suggestDocTitle } from "../../src/lib/knowledge-form-rules.ts";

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


test("suggestDocTitle: the first non-empty line, without Markdown heading marks or bullets, cut to the limit", () => {
  assert.equal(suggestDocTitle("\n\n# Parcelo billing architecture\nbody", 120), "Parcelo billing architecture");
  assert.equal(suggestDocTitle("### Deep heading ###\nx", 120), "Deep heading");
  assert.equal(suggestDocTitle("- a bullet first\nx", 120), "a bullet first");
  assert.equal(suggestDocTitle("Plain first line\nx", 120), "Plain first line");
  assert.equal(suggestDocTitle("   \n  ", 120), "");
  assert.equal(suggestDocTitle("x".repeat(300), 120).length, 120);
});

test("serverLength: a browser submits line breaks as CRLF, so each one counts twice (trimmed ends do not count)", () => {
  assert.equal(serverLength("ab\ncd"), 6);
  assert.equal(serverLength("  ab\n\ncd  "), 8);
  assert.equal(serverLength(""), 0);
});

test("line breaks near the limits: the button follows what the server will count", () => {
  // 49 characters plus one line break is 51 on the server: enough.
  assert.equal(addDocumentState("T", text(24) + "\n" + text(24)).canAdd, true);
  // 59,990 characters with 20 line breaks is 60,010 on the server: over, with the real overage in the hint.
  const over = addDocumentState("T", (text(2999) + "\n").repeat(20).slice(0, -1));
  assert.equal(over.canAdd, false);
  assert.match(over.hint, /\b\d+ characters over/);
});

test("suggestDocTitle: a first line of only symbols (a rule, empty heading) is skipped for the next line with words", () => {
  assert.equal(suggestDocTitle("---\n# \n\nReal title here\nbody", 120), "Real title here");
  assert.equal(suggestDocTitle("***\n---", 120), "");
  assert.equal(suggestDocTitle("Learning C #\nx", 120), "Learning C #");
  assert.equal(suggestDocTitle("**Bold title**\nx", 120), "Bold title");
});
