import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { THEME_SCRIPT, nextTheme } from "../../src/lib/theme.ts";

/** Runs the real pre-paint script against a fake browser and returns the theme it set. */
function run(opts: { stored?: string | null; prefersDark?: boolean; storageThrows?: boolean }) {
  const documentElement = { dataset: {} as Record<string, string> };
  runInNewContext(THEME_SCRIPT, {
    localStorage: {
      getItem: () => {
        if (opts.storageThrows) throw new Error("blocked");
        return opts.stored ?? null;
      },
    },
    window: { matchMedia: () => ({ matches: Boolean(opts.prefersDark) }) },
    document: { documentElement },
  });
  return documentElement.dataset.theme;
}

test("a saved choice wins over the operating system", () => {
  assert.equal(run({ stored: "dark", prefersDark: false }), "dark");
  assert.equal(run({ stored: "light", prefersDark: true }), "light");
});

test("with no saved choice the operating system decides", () => {
  assert.equal(run({ stored: null, prefersDark: true }), "dark");
  assert.equal(run({ stored: null, prefersDark: false }), "light");
});

test("a junk saved value is ignored", () => {
  assert.equal(run({ stored: "purple", prefersDark: true }), "dark");
  assert.equal(run({ stored: "", prefersDark: false }), "light");
});

test("blocked storage (private mode, cookies off) falls back to light instead of breaking the page", () => {
  assert.equal(run({ storageThrows: true, prefersDark: true }), "light");
});

test("the toggle flips between the two themes, and an unknown state becomes dark", () => {
  assert.equal(nextTheme("light"), "dark");
  assert.equal(nextTheme("dark"), "light");
  assert.equal(nextTheme(undefined), "dark");
  assert.equal(nextTheme("nonsense"), "dark");
});
