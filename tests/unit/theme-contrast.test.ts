import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");

/** The `--name: #hex` variables inside the CSS block that starts at `marker`. */
function themeVars(marker: string): Record<string, string> {
  const start = css.indexOf(marker);
  assert.ok(start >= 0, `block not found: ${marker}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  const vars: Record<string, string> = {};
  for (const m of css.slice(open, close).matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) vars[m[1]] = m[2];
  return vars;
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [text colour, background colour]: every pair the UI actually draws text on.
const PAIRS: [string, string][] = [
  ["foreground", "background"],
  ["foreground", "surface"],
  ["muted", "background"],
  ["muted", "surface"],
  ["accent-text", "accent-soft"],
  ["accent-text", "surface"],
  ["on-accent", "accent"],
  ["on-accent", "accent-end"],
  ["danger-text", "danger-soft"],
  ["warning-text", "warning-soft"],
  ["success-text", "success-soft"],
  ["danger-text", "surface"],
  ["surface", "danger-text"], // the Delete confirmation button: surface-coloured text on a danger-text fill
  ["muted", "accent-soft"], // chips, code blocks, placeholders on tinted fills
  ["accent-text", "background"], // the header logo
  ["foreground", "accent-soft"], // your own message bubbles
];

// Non-text contrast (focus ring, 3:1) against the page and card backgrounds.
const RING_PAIRS: [string, string][] = [["accent", "background"], ["accent", "surface"]];

for (const name of ["light", "dark"] as const) {
  test(`${name} theme: every text and background pair has at least 4.5:1 contrast`, () => {
    const vars = name === "light" ? themeVars(":root {") : darkVars();
    for (const [fg, bg] of PAIRS) {
      assert.ok(vars[fg] && vars[bg], `${name}: missing --${fg} or --${bg}`);
      const r = ratio(vars[fg], vars[bg]);
      assert.ok(r >= 4.5, `${name}: --${fg} (${vars[fg]}) on --${bg} (${vars[bg]}) is ${r.toFixed(2)}:1`);
    }
    for (const [fg, bg] of RING_PAIRS) {
      const r = ratio(vars[fg], vars[bg]);
      assert.ok(r >= 3, `${name}: focus ring --${fg} on --${bg} is ${r.toFixed(2)}:1, needs 3:1`);
    }
  });
}

/** The dark theme lives in :root[data-theme="dark"]: the light variables first, overridden by the ones inside it. */
function darkVars(): Record<string, string> {
  const light = themeVars(":root {");
  const start = css.indexOf(':root[data-theme="dark"]');
  assert.ok(start >= 0, "dark block not found");
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  const dark: Record<string, string> = {};
  for (const m of css.slice(open, close).matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) dark[m[1]] = m[2];
  return { ...light, ...dark };
}
