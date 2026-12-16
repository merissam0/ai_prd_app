import { test } from "node:test";
import assert from "node:assert/strict";
import { prepareImportedText, suggestTitle, importErrorMessage, MIN_IMPORT_CHARS } from "../../src/lib/prd-import.ts";

const MAX = 40_000;
const long = (n: number) => "word ".repeat(Math.ceil(n / 5)).slice(0, n);

test("joins pages with a blank line and keeps the text", () => {
  const r = prepareImportedText(["Page one text. " + long(60), "Page two text."], MAX);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.ok(r.text.includes("Page one text."));
    assert.ok(r.text.includes("\n\nPage two text."));
  }
});

test("collapses runs of blank lines and trailing spaces, and strips control characters", () => {
  const r = prepareImportedText([`Title\n\n\n\n\nBody with trailing   \u0000\u0007 chars ${long(60)}`], MAX);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.ok(!/\n{3,}/.test(r.text));
    assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(r.text));
    assert.ok(!/ +\n/.test(r.text));
  }
});

test("a PDF with no selectable text (a scan) is reported as empty", () => {
  for (const pages of [[], [""], ["   \n\n  ", "\n"]]) {
    const r = prepareImportedText(pages, MAX);
    assert.deepEqual(r.ok ? null : r.reason, "empty");
  }
});

test("text shorter than the minimum is reported as too short, not reviewed", () => {
  const r = prepareImportedText(["Hello world"], MAX);
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.equal(r.reason, "too_short");
    assert.equal(r.chars, "Hello world".length);
  }
  assert.ok(MIN_IMPORT_CHARS >= 20);
});

test("text over the limit is rejected with by-how-much, never truncated", () => {
  const r = prepareImportedText([long(MAX + 1234)], MAX);
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.equal(r.reason, "too_long");
    assert.ok(r.chars > MAX);
  }
});

test("text exactly at the limit is accepted", () => {
  const r = prepareImportedText([long(MAX)], MAX);
  assert.equal(r.ok, true);
});

test("suggestTitle uses the first non-empty line, trimmed and capped", () => {
  assert.equal(suggestTitle("\n\n  Export Dashboard PRD  \nmore text", 100), "Export Dashboard PRD");
  assert.equal(suggestTitle("x".repeat(300), 100).length, 100);
  assert.equal(suggestTitle("   \n  ", 100), "");
});

test("error messages tell the user what to do and name the numbers", () => {
  assert.match(importErrorMessage({ ok: false, reason: "empty", chars: 0 }, MAX), /paste/i);
  assert.match(importErrorMessage({ ok: false, reason: "too_short", chars: 5 }, MAX), /paste/i);
  const m = importErrorMessage({ ok: false, reason: "too_long", chars: 41_234 }, MAX);
  assert.match(m, /1,234/);
  assert.match(m, /40,000/);
});
