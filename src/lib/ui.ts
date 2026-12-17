// Hover darkens (never brightens) filled buttons, so white text keeps its contrast.
// Shared class strings for the "Modern SaaS" look. Colours come from the tokens in globals.css.
export const ui = {
  input: "w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm shadow-sm placeholder:text-muted",
  /** Primary button: gradient accent. */
  btn: "inline-flex items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent-end px-4 py-2 text-sm font-semibold text-on-accent shadow-sm hover:brightness-95 disabled:opacity-60",
  /** Secondary button: outlined. */
  btn2: "inline-flex items-center justify-center rounded-xl border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:bg-accent-soft disabled:opacity-60",
  card: "rounded-2xl border border-line bg-surface shadow-sm",
  chip: "rounded-full bg-accent-soft px-3 py-1 text-xs font-medium text-accent-text hover:brightness-95 disabled:opacity-50",
  pill: "inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-text",
} as const;
