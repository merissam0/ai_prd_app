// The header tabs for signed-in users, and which one is "current" for a path. Pure, so it is unit tested.
export const NAV_ITEMS = [
  { label: "PRDs", href: "/" },
  { label: "Product documents", href: "/knowledge" },
] as const;

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/** The href of the tab to highlight for this path, or null on pages that belong to neither (sign-in, reset...). */
export function activeNavHref(pathname: string): string | null {
  if (pathname === "/" || under(pathname, "/prds")) return "/";
  if (under(pathname, "/knowledge")) return "/knowledge";
  return null;
}
