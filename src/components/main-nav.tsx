"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { NAV_ITEMS, activeNavHref } from "@/lib/nav";

const base = "whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium";
const idle = `${base} text-muted hover:bg-accent-soft hover:text-foreground`;
const current = `${base} bg-accent-soft text-accent-text`;

/** Header tabs: inline from the small breakpoint up; on a phone they sit behind a menu button. */
export function MainNav() {
  const active = activeNavHref(usePathname());
  const [open, setOpen] = useState(false);
  return (
    <>
      <nav aria-label="Main" className="hidden items-center gap-1 sm:flex">
        {NAV_ITEMS.map((i) => (
          <Link key={i.href} href={i.href} aria-current={active === i.href ? "page" : undefined} className={active === i.href ? current : idle}>
            {i.label}
          </Link>
        ))}
      </nav>
      <div className="sm:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label="Menu"
          onClick={() => setOpen((o) => !o)}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface hover:bg-accent-soft"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
        {open && (
          <nav id="mobile-menu" aria-label="Main" className="absolute inset-x-0 top-full z-20 space-y-1 border-b border-line bg-surface p-3 shadow-lg">
            {NAV_ITEMS.map((i) => (
              <Link
                key={i.href}
                href={i.href}
                aria-current={active === i.href ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={`block ${active === i.href ? current : idle}`}
              >
                {i.label}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </>
  );
}
