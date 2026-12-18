// Regenerates src/app/favicon.ico and src/app/apple-icon.png from src/app/icon.svg.
// Run: node scripts/make-icons.mjs
// Needs `sharp`, which is NOT in package.json: npm installs it as an optional dependency of Next, so it is
// normally present in node_modules. sharp cannot write .ico, so the ICO container (a 6-byte header, one 16-byte
// entry per image, then PNG images) is assembled by hand below.
import { createRequire } from "node:module";
import fs from "node:fs";

const sharp = createRequire(import.meta.url)("sharp");
const dir = new URL("../src/app/", import.meta.url);
const svg = fs.readFileSync(new URL("icon.svg", dir), "utf8");
const fromSvg = (text, n) => sharp(Buffer.from(text), { density: 600 }).resize(n, n).png();

// apple-icon: full-bleed square, because iOS applies its own rounded corners.
await fromSvg(svg.replace(' rx="14"', ""), 180).toFile(new URL("apple-icon.png", dir).pathname);

const sizes = [16, 32, 48];
const pngs = await Promise.all(sizes.map((n) => fromSvg(svg, n).toBuffer()));
const header = Buffer.alloc(6);
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const entries = sizes.map((n, i) => {
  const e = Buffer.alloc(16);
  e.writeUInt8(n, 0); // width
  e.writeUInt8(n, 1); // height
  e.writeUInt16LE(1, 4); // colour planes
  e.writeUInt16LE(32, 6); // bits per pixel
  e.writeUInt32LE(pngs[i].length, 8);
  e.writeUInt32LE(offset, 12);
  offset += pngs[i].length;
  return e;
});
fs.writeFileSync(new URL("favicon.ico", dir).pathname, Buffer.concat([header, ...entries, ...pngs]));
console.log("wrote favicon.ico and apple-icon.png");
