// How a reply's cost is shown. Import-free so plain Node can test it. The number itself is OpenRouter's, never ours.

/** "$0.0015" for under a cent (so tiny costs are not shown as $0.00), "$0.12" from a cent up, null when unknown. */
export function formatCost(usd: number | null): string | null {
  if (usd === null) return null;
  return usd < 0.01 ? `$${usd.toFixed(4)}` : `$${usd.toFixed(2)}`;
}
