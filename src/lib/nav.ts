// The header tabs for signed-in users, and which one is "current" for a path. Pure, so it is unit tested.
// The logo is not a tab: it leads to "/", the dashboard (New PRD card, Product documents card, the PRD list).
export const NAV_ITEMS = [
  { label: "PRDs", href: "/prds" },
  { label: "Product documents", href: "/knowledge" },
] as const;

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/** The href of the tab to highlight for this path, or null on pages that belong to no tab (home, sign-in, reset...). */
export function activeNavHref(pathname: string): string | null {
  if (under(pathname, "/prds")) return "/prds";
  if (under(pathname, "/knowledge")) return "/knowledge";
  return null;
}
