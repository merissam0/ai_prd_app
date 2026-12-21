// How a reply's cost is shown. Import-free so plain Node can test it. The number itself is OpenRouter's, never ours.

/** "$0.0015" for under a cent (so tiny costs are not shown as $0.00), "$0.12" from a cent up, null when unknown. */
export function formatCost(usd: number | null): string | null {
  if (usd === null) return null;
  if (usd > 0 && usd < 0.00005) return "<$0.0001"; // a real charge is never shown as a true zero
  return usd < 0.01 ? `$${usd.toFixed(4)}` : `$${usd.toFixed(2)}`;
}
