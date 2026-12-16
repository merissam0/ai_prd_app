// Light/dark theme. Import-free so plain Node can unit test it.
// The theme is the `data-theme` attribute on <html>; globals.css switches the colour tokens on it.

export type Theme = "light" | "dark";
export const THEME_KEY = "theme";

/**
 * Runs in <head> before the page paints, so there is no flash of the wrong theme: a saved choice wins, otherwise
 * the operating system's setting, and if storage is blocked it falls back to light.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}})()`;

/** What the toggle switches to. An unknown or missing current theme becomes dark. */
export function nextTheme(current: string | undefined): Theme {
  return current === "dark" ? "light" : "dark";
}
