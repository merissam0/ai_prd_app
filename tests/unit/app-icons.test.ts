import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const appDir = new URL("../../src/app/", import.meta.url);
const files = readdirSync(appDir);
const iconFiles = files.filter((f) => /^(favicon|icon\d*|apple-icon\d*)\./.test(f));

// src/proxy.ts skips these paths, so signed-out visitors can load them (the sign-in page needs its icon).
const proxySource = readFileSync(new URL("../../src/proxy.ts", import.meta.url), "utf8");
const skipped = proxySource.match(/favicon\.ico\|\.\*\\\\\.\(\?:([a-z|]+)\)\$/);

test("the proxy matcher still skips image extensions (the pattern this test relies on)", () => {
  assert.ok(skipped, "could not find the extension list in src/proxy.ts; update this test");
});

test("the app has a favicon, an icon and an apple icon", () => {
  assert.ok(iconFiles.includes("favicon.ico"));
  assert.ok(iconFiles.some((f) => f.startsWith("icon.")));
  assert.ok(iconFiles.some((f) => f.startsWith("apple-icon.")));
});

test("icons are static files with an extension the proxy skips, never code-generated routes (those live at /icon and would redirect signed-out visitors to /login)", () => {
  const extensions = (skipped?.[1] ?? "").split("|");
  for (const f of iconFiles) {
    const ext = f.split(".").pop()!;
    assert.ok(!["ts", "tsx", "js", "jsx"].includes(ext), `${f} is a generated route`);
    assert.ok(extensions.includes(ext), `${f}: the proxy does not skip .${ext}`);
  }
});

test("favicon.ico is a real ICO file and not the Next.js default (15,086 bytes)", () => {
  const buf = readFileSync(new URL("favicon.ico", appDir));
  assert.equal(buf.readUInt16LE(0), 0, "ICO reserved field");
  assert.equal(buf.readUInt16LE(2), 1, "ICO type");
  assert.ok(buf.length < 10_000, `favicon.ico is ${buf.length} bytes: the default Next.js icon is 15,086 bytes`);
});

/** Width and height from a PNG's IHDR chunk. */
function pngSize(png: Buffer): [number, number] {
  assert.equal(png.subarray(1, 4).toString("latin1"), "PNG", "not a PNG");
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

test("apple-icon.png is a 180 x 180 PNG", () => {
  assert.deepEqual(pngSize(readFileSync(new URL("apple-icon.png", appDir))), [180, 180]);
});

test("every image inside favicon.ico is a PNG whose real size matches the size its entry declares (16, 32 and 48)", () => {
  const ico = readFileSync(new URL("favicon.ico", appDir));
  const count = ico.readUInt16LE(4);
  assert.deepEqual(
    Array.from({ length: count }, (_, i) => ico.readUInt8(6 + 16 * i)),
    [16, 32, 48],
  );
  for (let i = 0; i < count; i++) {
    const entry = 6 + 16 * i;
    const declared = ico.readUInt8(entry);
    const length = ico.readUInt32LE(entry + 8);
    const offset = ico.readUInt32LE(entry + 12);
    assert.ok(offset + length <= ico.length, `entry ${i} runs past the end of the file`);
    assert.deepEqual(pngSize(ico.subarray(offset, offset + length)), [declared, declared]);
  }
});
