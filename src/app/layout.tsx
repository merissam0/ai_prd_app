import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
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
  title: "ai_prd_app: stress-test your PRD",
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
        <header className="border-b border-line bg-surface/80 backdrop-blur">
          <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4">
            <Link href="/" className="flex items-center gap-2 font-bold tracking-tight text-accent-text">
              <span aria-hidden="true" className="h-5 w-5 rounded-md bg-gradient-to-br from-accent to-accent-end" />
              ai_prd_app
            </Link>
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
