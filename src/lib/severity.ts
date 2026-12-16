// The reviewer tags each gap as "### 1. Title (Severity: High)". The UI shows the tag as a pill.
// Import-free so plain Node can unit test it.

export type Severity = "high" | "medium" | "low";

/** Splits a trailing "(Severity: High|Medium|Low)" off a heading. Anything else is returned unchanged. */
export function splitSeverity(text: string): { title: string; severity: Severity | null } {
  const m = text.match(/^(.*\S)\s*\(\s*severity\s*:\s*(high|medium|low)\s*\)\s*\.?\s*$/i);
  if (!m) return { title: text, severity: null };
  return { title: m[1], severity: m[2].toLowerCase() as Severity };
}
