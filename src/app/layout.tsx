import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { UserNav } from "@/components/user-nav";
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
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <header className="border-b border-zinc-200 dark:border-zinc-800">
          <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4">
            <Link href="/" className="font-semibold tracking-tight">
              ai_prd_app
            </Link>
            {/* Reads the session, so it streams in behind a Suspense boundary. */}
            <Suspense fallback={<span className="text-sm text-zinc-400">&nbsp;</span>}>
              <UserNav />
            </Suspense>
          </div>
        </header>
        <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">{children}</div>
      </body>
    </html>
  );
}
