import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extensionFor,
  kindOf,
  isObjectMissing,
  isNotFoundError,
  attachmentBytesOk,
  checkReplyAttachments,
  orphanPaths,
  isSurplusSibling,
  sanitizeDisplayName,
  sniffAttachment,
  validateUploadRequest,
  type Existing,
  type FileMeta,
} from "../../src/lib/attachments/rules.ts";

const MB = 1024 * 1024;
const bytes = (...b: number[]) => new Uint8Array(b);
const pad = (head: number[], total = Math.max(32, head.length)) => {
  const a = new Uint8Array(total);
  a.set(head);
  return a;
};
const none: Existing = { prdImageCount: 0, prdPdfCount: 0, prdBytes: 0, userCount: 0 };
const img = (name = "a.png", size = 3 * MB, type = "image/png"): FileMeta => ({ name, type, size });

test("sniffAttachment recognises a PNG by its signature", () => {
  assert.equal(sniffAttachment(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "image/png");
});

test("sniffAttachment recognises a JPEG by its signature", () => {
  assert.equal(sniffAttachment(pad([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
});

test("sniffAttachment recognises a WebP: RIFF, 4 size bytes, WEBP", () => {
  const webp = pad([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
  assert.equal(sniffAttachment(webp), "image/webp");
});

test("sniffAttachment rejects HTML, an exe, an SVG, and empty or tiny input", () => {
  const enc = (s: string) => pad([...new TextEncoder().encode(s)]);
  assert.equal(sniffAttachment(enc("<html><body>hi</body></html>")), null);
  assert.equal(sniffAttachment(enc("MZ\x90\x00\x03")), null);
  assert.equal(sniffAttachment(enc('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
  assert.equal(sniffAttachment(new Uint8Array(0)), null);
  assert.equal(sniffAttachment(bytes(0x89, 0x50, 0x4e)), null);
});

test("sniffAttachment does not accept RIFF that is not WebP", () => {
  const wav = pad([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45]);
  assert.equal(sniffAttachment(wav), null);
});

test("extensionFor maps each mime to its extension", () => {
  assert.equal(extensionFor("image/png"), "png");
  assert.equal(extensionFor("image/jpeg"), "jpg");
  assert.equal(extensionFor("image/webp"), "webp");
});

test("sanitizeDisplayName strips path separators", () => {
  const out = sanitizeDisplayName("../../etc/passwd.png");
  assert.ok(!out.includes("/") && !out.includes("\\"), out);
});

test("sanitizeDisplayName cuts a 500-character name to 200", () => {
  assert.equal(sanitizeDisplayName("a".repeat(500)).length, 200);
});

test("sanitizeDisplayName removes control characters and the RTL override", () => {
  const out = sanitizeDisplayName("mo\u0000ck‮exe.png\n");
  assert.ok(!/[\u0000-\u001f‮]/.test(out), JSON.stringify(out));
});

test("sanitizeDisplayName falls back to 'image' when nothing is left", () => {
  assert.equal(sanitizeDisplayName("\u0000‮//"), "image");
});

test("validateUploadRequest rejects empty and tiny files by name", () => {
  for (const size of [0, 1]) {
    const r = validateUploadRequest([img("empty.png", size)], none);
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /empty\.png/);
  }
});

test("validateUploadRequest rejects a file over 5 MB", () => {
  const r = validateUploadRequest([img("big.png", 5 * MB + 1)], none);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /big\.png/);
});

test("validateUploadRequest rejects SVG", () => {
  assert.equal(validateUploadRequest([img("x.svg", 1000, "image/svg+xml")], none).ok, false);
});

test("validateUploadRequest rejects a 7th image", () => {
  const r = validateUploadRequest([img("seventh.png", MB)], { ...none, prdImageCount: 6 });
  assert.equal(r.ok, false);
});

test("validateUploadRequest rejects a batch that pushes the PRD past 20 MB", () => {
  const r = validateUploadRequest([img("a.png", 4 * MB)], { ...none, prdImageCount: 4, prdBytes: 17 * MB });
  assert.equal(r.ok, false);
});

test("validateUploadRequest rejects the 101st attachment for a user", () => {
  assert.equal(validateUploadRequest([img()], { ...none, userCount: 100 }).ok, false);
});

test("validateUploadRequest accepts six 3 MB files (18 MB)", () => {
  const files = Array.from({ length: 6 }, (_, i) => img(`m${i}.png`, 3 * MB));
  assert.deepEqual(validateUploadRequest(files, none), { ok: true });
});

test("validateUploadRequest gives a non-empty error for every rejection", () => {
  const cases: [FileMeta[], Existing][] = [
    [[img("a.png", 0)], none],
    [[img("a.png", 6 * MB)], none],
    [[img("a.svg", 10, "image/svg+xml")], none],
    [[img()], { ...none, prdImageCount: 6 }],
    [[img()], { ...none, userCount: 100 }],
  ];
  for (const [files, existing] of cases) {
    const r = validateUploadRequest(files, existing);
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.error.length > 0);
  }
});

test("isObjectMissing: storage reports a missing object as data:false WITH a NoSuchKey error", () => {
  assert.equal(isObjectMissing({ data: false, error: { code: "NoSuchKey", statusCode: "404" } }), true);
});

test("isObjectMissing: a clean data:false means missing", () => {
  assert.equal(isObjectMissing({ data: false, error: null }), true);
});

test("isObjectMissing: a present object is not missing", () => {
  assert.equal(isObjectMissing({ data: true, error: null }), false);
});

test("isObjectMissing: a network or server failure is unsure, so the row is kept", () => {
  assert.equal(isObjectMissing({ data: null, error: { message: "fetch failed" } }), false);
  assert.equal(isObjectMissing({ data: false, error: { statusCode: "500" } }), false);
});

test("isNotFoundError: only a clear not-found counts, never a network or server failure", () => {
  assert.equal(isNotFoundError({ code: "NoSuchKey", statusCode: "404" }), true);
  assert.equal(isNotFoundError({ statusCode: "404" }), true);
  assert.equal(isNotFoundError({ message: "Object not found" }), true);
  assert.equal(isNotFoundError({ message: "fetch failed" }), false);
  assert.equal(isNotFoundError({ statusCode: "503" }), false);
  assert.equal(isNotFoundError(null), false);
});

test("attachmentBytesOk: the stored object must match the row's declared size and the image cap", () => {
  assert.equal(attachmentBytesOk(178, 178, "image/png"), true);
  assert.equal(attachmentBytesOk(10 * MB, 12, "image/png"), false); // row says 12 bytes, object is 10 MB
  assert.equal(attachmentBytesOk(12, 178, "image/png"), false);
  assert.equal(attachmentBytesOk(5 * MB + 1, 5 * MB + 1, "image/png"), false);
  assert.equal(attachmentBytesOk(5 * MB, 5 * MB, "image/png"), true);
});

test("checkReplyAttachments: refuses a PRD with too many files or too many bytes before anything is downloaded", () => {
  const files = (n: number, size: number) => Array.from({ length: n }, () => ({ sizeBytes: size, mime: "image/png" as const }));
  assert.deepEqual(checkReplyAttachments(files(6, 3 * MB)), { ok: true });
  assert.equal(checkReplyAttachments(files(7, 1000)).ok, false);
  assert.equal(checkReplyAttachments(files(5, 5 * MB)).ok, false); // 25 MB
  assert.deepEqual(checkReplyAttachments([]), { ok: true });
});

test("orphanPaths: objects in storage with no attachments row, and nothing else", () => {
  assert.deepEqual(orphanPaths(["u/p/a.png", "u/p/b.png", "u/p/c.png"], ["u/p/a.png"]), ["u/p/b.png", "u/p/c.png"]);
  assert.deepEqual(orphanPaths(["u/p/a.png"], ["u/p/a.png", "u/p/gone.png"]), []);
  assert.deepEqual(orphanPaths([], ["u/p/a.png"]), []);
});

// ---- PDF (PR B) ----
const pdfMeta = (name = "spec.pdf", size = 2 * MB): FileMeta => ({ name, type: "application/pdf", size });

test("sniffAttachment recognises a PDF by %PDF-", () => {
  assert.equal(sniffAttachment(pad([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])), "application/pdf");
});

test("sniffAttachment rejects things that merely resemble a PDF header", () => {
  assert.equal(sniffAttachment(pad([0x25, 0x50, 0x44])), null);
  assert.equal(sniffAttachment(pad([...new TextEncoder().encode("%PDX-1.4")])), null);
  assert.equal(sniffAttachment(pad([0x20, 0x25, 0x50, 0x44, 0x46, 0x2d])), null); // not at offset 0
});

test("extensionFor and kindOf cover PDF", () => {
  assert.equal(extensionFor("application/pdf"), "pdf");
  assert.equal(kindOf("application/pdf"), "pdf");
  assert.equal(kindOf("image/webp"), "image");
});

test("validateUploadRequest accepts two PDFs of 9 MB (18 MB)", () => {
  assert.deepEqual(validateUploadRequest([pdfMeta("a.pdf", 9 * MB), pdfMeta("b.pdf", 9 * MB)], none), { ok: true });
});

test("validateUploadRequest rejects a 3rd PDF, naming the limit", () => {
  const r = validateUploadRequest([pdfMeta()], { ...none, prdPdfCount: 2 });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /PDF/);
});

test("validateUploadRequest rejects a PDF over 10 MB", () => {
  const r = validateUploadRequest([pdfMeta("huge.pdf", 10 * MB + 1)], none);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /huge\.pdf/);
});

test("validateUploadRequest rejects PDFs plus images that pass 20 MB together", () => {
  const r = validateUploadRequest([pdfMeta("a.pdf", 9 * MB)], { ...none, prdPdfCount: 1, prdImageCount: 3, prdBytes: 12 * MB });
  assert.equal(r.ok, false);
});

test("validateUploadRequest still allows an image next to PDFs, and counts the kinds separately", () => {
  assert.deepEqual(validateUploadRequest([img("m.png", MB)], { ...none, prdPdfCount: 2 }), { ok: true });
  assert.deepEqual(validateUploadRequest([pdfMeta()], { ...none, prdImageCount: 6 }), { ok: true });
});

test("validateUploadRequest still refuses executables and SVG", () => {
  assert.equal(validateUploadRequest([{ name: "x.exe", type: "application/x-msdownload", size: 1000 }], none).ok, false);
});

test("attachmentBytesOk: a PDF may be 10 MB, an image may not", () => {
  assert.equal(attachmentBytesOk(10 * MB, 10 * MB, "application/pdf"), true);
  assert.equal(attachmentBytesOk(10 * MB + 1, 10 * MB + 1, "application/pdf"), false);
  assert.equal(attachmentBytesOk(10 * MB, 10 * MB, "image/png"), false);
});

test("checkReplyAttachments refuses 3 PDFs and counts bytes across kinds", () => {
  const pdf = { sizeBytes: MB, mime: "application/pdf" as const };
  assert.equal(checkReplyAttachments([pdf, pdf, pdf]).ok, false);
  assert.deepEqual(checkReplyAttachments([pdf, pdf, { sizeBytes: MB, mime: "image/png" as const }]), { ok: true });
  assert.equal(checkReplyAttachments([{ sizeBytes: 10 * MB, mime: "application/pdf" }, { sizeBytes: 10 * MB, mime: "application/pdf" }, { sizeBytes: MB, mime: "image/png" }]).ok, false);
});

test("isSurplusSibling: earlier rows win, per kind", () => {
  const png = (id: string) => ({ id, sizeBytes: MB, mime: "image/png" as const });
  const pdf = (id: string) => ({ id, sizeBytes: MB, mime: "application/pdf" as const });
  const siblings = [pdf("p1"), png("i1"), pdf("p2"), pdf("p3"), png("i2")]; // already ordered by created_at, id
  assert.equal(isSurplusSibling(siblings, "p2"), false); // 2nd PDF is allowed
  assert.equal(isSurplusSibling(siblings, "p3"), true); // 3rd PDF is surplus
  assert.equal(isSurplusSibling(siblings, "i2"), false); // images are counted separately from PDFs
  assert.equal(isSurplusSibling(siblings, "p1"), false);
});

test("isSurplusSibling: running total over 20 MB makes the later row surplus", () => {
  const big = (id: string, mime: "image/png" | "application/pdf", sizeBytes: number) => ({ id, sizeBytes, mime });
  const siblings = [big("a", "application/pdf", 10 * MB), big("b", "application/pdf", 9 * MB), big("c", "image/png", 2 * MB)];
  assert.equal(isSurplusSibling(siblings, "b"), false); // 19 MB
  assert.equal(isSurplusSibling(siblings, "c"), true); // 21 MB
});

test("isSurplusSibling: an unknown id is not surplus", () => {
  assert.equal(isSurplusSibling([], "nope"), false);
});
