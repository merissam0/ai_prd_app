import { test } from "node:test";
import assert from "node:assert/strict";
import { prepareImportedText, suggestTitle, importErrorMessage, isPdfBytes, MAX_IMPORT_PDF_BYTES, MIN_IMPORT_CHARS } from "../../src/lib/prd-import.ts";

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
});

test("text over the limit is rejected with by-how-much, never truncated", () => {
  const r = prepareImportedText([long(MAX + 1234)], MAX);
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.equal(r.reason, "too_long");
    assert.ok(r.chars > MAX);
  }
});

const exact = (n: number) => "a".repeat(n); // no whitespace, so trimming cannot shorten it

test("the limit is inclusive: exactly MAX characters pass, MAX + 1 fail", () => {
  assert.equal(prepareImportedText([exact(MAX)], MAX).ok, true);
  const over = prepareImportedText([exact(MAX + 1)], MAX);
  assert.equal(over.ok, false);
  if (!over.ok) assert.equal(over.reason, "too_long");
});

test("the minimum is inclusive: MIN characters pass, MIN - 1 fail", () => {
  assert.equal(prepareImportedText([exact(MIN_IMPORT_CHARS)], MAX).ok, true);
  const short = prepareImportedText([exact(MIN_IMPORT_CHARS - 1)], MAX);
  assert.equal(short.ok, false);
  if (!short.ok) assert.equal(short.reason, "too_short");
});

test("Windows and old-Mac line endings are normalised to \\n before blank lines are collapsed", () => {
  const r = prepareImportedText([`Line one\r\n\r\n\r\n\r\nLine two\rLine three ${exact(60)}`], MAX);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.ok(!r.text.includes("\r"));
    assert.ok(!/\n{3,}/.test(r.text));
    assert.ok(r.text.startsWith("Line one\n\nLine two\nLine three"));
  }
});

test("suggestTitle never exceeds the limit in UTF-16 units and never splits a surrogate pair", () => {
  const t = suggestTitle("😀".repeat(100), 101); // each emoji is 2 UTF-16 units
  assert.ok(t.length <= 101);
  assert.equal(t, "😀".repeat(50));
  assert.ok(!/[\ud800-\udbff]$/.test(t));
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

test("isPdfBytes decides from the first bytes (%PDF-), not from a name or declared type", () => {
  const enc = (t: string) => new TextEncoder().encode(t);
  assert.equal(isPdfBytes(enc("%PDF-1.7\n...")), true);
  assert.equal(isPdfBytes(enc("<html>not a pdf</html>")), false);
  assert.equal(isPdfBytes(enc("%PDF")), false); // too short to carry the full signature
  assert.equal(isPdfBytes(new Uint8Array(0)), false);
  assert.equal(isPdfBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), false); // a PNG
});

test("the PDF import size cap is 10 MB", () => {
  assert.equal(MAX_IMPORT_PDF_BYTES, 10 * 1024 * 1024);
});
