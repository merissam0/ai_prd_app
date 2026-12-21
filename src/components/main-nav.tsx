"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NAV_ITEMS, activeNavHref } from "@/lib/nav";

const base = "whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium";
const idle = `${base} text-muted hover:bg-accent-soft hover:text-foreground`;
const current = `${base} bg-accent-soft text-accent-text`;

function NavLinks({ active, block, onNavigate }: { active: string | null; block?: boolean; onNavigate?: () => void }) {
  return NAV_ITEMS.map((i) => (
    <Link
      key={i.href}
      href={i.href}
      aria-current={active === i.href ? "page" : undefined}
      onClick={onNavigate}
      className={`${block ? "block " : ""}${active === i.href ? current : idle}`}
    >
      {i.label}
    </Link>
  ));
}

/** Header tabs: inline from the small breakpoint up; on a phone they sit behind a menu button. */
export function MainNav() {
  const pathname = usePathname();
  const active = activeNavHref(pathname);
  // The menu is open "for" one path: any navigation (a tab, a link in the page, Back) changes the path, so it closes
  // by itself without an effect that sets state.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === pathname;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenFor(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <nav aria-label="Main" className="hidden items-center gap-1 sm:flex">
        <NavLinks active={active} />
      </nav>
      <div className="sm:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? "mobile-menu" : undefined}
          aria-label="Menu"
          onClick={() => setOpenFor(open ? null : pathname)}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface hover:bg-accent-soft"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
        {open && (
          <nav id="mobile-menu" aria-label="Main" className="absolute inset-x-0 top-full z-20 space-y-1 border-b border-line bg-surface p-3 shadow-lg">
            <NavLinks active={active} block onNavigate={() => setOpenFor(null)} />
          </nav>
        )}
      </div>
    </>
  );
}
