import { test } from "node:test";
import assert from "node:assert/strict";
import { extensionFor, fitWithin, nextQuality, sniffImage } from "../../src/lib/image-rules.ts";

const bytes = (...b: number[]) => Uint8Array.from(b);
const ascii = (s: string) => Array.from(s).map((c) => c.charCodeAt(0));

test("PNG, JPEG and WebP signatures are recognised", () => {
  assert.equal(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0)), "image/png");
  assert.equal(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0)), "image/jpeg");
  assert.equal(sniffImage(bytes(...ascii("RIFF"), 1, 2, 3, 4, ...ascii("WEBP"), 0)), "image/webp");
});

test("a bare RIFF container that is not WebP is refused", () => {
  assert.equal(sniffImage(bytes(...ascii("RIFF"), 1, 2, 3, 4, ...ascii("WAVE"), 0)), null);
});

test("HTML, SVG, GIF, PDF, empty and tiny inputs are refused", () => {
  for (const text of ["<html><body>", "<svg xmlns", "GIF89a....", "%PDF-1.7 ....", ""]) {
    assert.equal(sniffImage(bytes(...ascii(text))), null, text);
  }
  assert.equal(sniffImage(bytes(0x89, 0x50, 0x4e)), null);
});

test("a file renamed .png but starting with %PDF is refused (bytes decide, not the name)", () => {
  assert.equal(sniffImage(bytes(...ascii("%PDF-1.4\n%âãÏÓ"))), null);
});

test("extensionFor maps the three types", () => {
  assert.equal(extensionFor("image/png"), "png");
  assert.equal(extensionFor("image/jpeg"), "jpg");
  assert.equal(extensionFor("image/webp"), "webp");
});

test("fitWithin shrinks the long side, keeps the ratio, never upscales and never gives a zero side", () => {
  assert.deepEqual(fitWithin(4000, 2000, 1568), { width: 1568, height: 784 });
  assert.deepEqual(fitWithin(2000, 4000, 1568), { width: 784, height: 1568 });
  assert.deepEqual(fitWithin(800, 600, 1568), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(1, 5000, 1568), { width: 1, height: 1568 });
});

test("nextQuality steps down and then gives up", () => {
  assert.equal(nextQuality(0.9), 0.8);
  assert.equal(nextQuality(0.8), 0.7);
  assert.equal(nextQuality(0.7), 0.6);
  assert.equal(nextQuality(0.6), null);
});
