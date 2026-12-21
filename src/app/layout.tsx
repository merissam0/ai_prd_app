import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { MainTabs } from "@/components/main-tabs";
import { UserNav } from "@/components/user-nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "PRD Helper: stress-test your PRD",
  description: "Paste a near-final PRD and talk it through with an AI reviewer before it goes to review.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: THEME_SCRIPT sets data-theme before React loads.
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* A fixed string from src/lib/theme.ts (no user input): sets the theme before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <header className="relative z-30 border-b border-line bg-surface/80 backdrop-blur">
          <div className="relative mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4">
            <div className="flex items-center gap-4">
              <Link href="/" className="flex items-center gap-2 whitespace-nowrap font-bold tracking-tight text-accent-text">
                <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-md bg-gradient-to-br from-accent to-accent-end">
                  <svg viewBox="0 0 24 24" className="h-3 w-3 text-on-accent" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </span>
                PRD Helper
              </Link>
              <Suspense fallback={null}>
                <MainTabs />
              </Suspense>
            </div>
            <div className="flex items-center gap-3">
              {/* Reads the session, so it streams in behind a Suspense boundary. */}
              <Suspense fallback={<span className="text-sm">&nbsp;</span>}>
                <UserNav />
              </Suspense>
              <ThemeToggle />
            </div>
          </div>
        </header>
        <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">{children}</div>
      </body>
    </html>
  );
}
