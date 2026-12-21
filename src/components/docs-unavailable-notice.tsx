"use client";

import { useEffect } from "react";
import { DOCS_UNAVAILABLE_NOTICE } from "@/lib/reply-state";

// Shown once, right after a first review that ran without the product documents. The address parameter that asked for
// it is removed straight away, so a reload or a bookmark later does not repeat a notice that may no longer be true.
export function DocsUnavailableNotice() {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("docs") === "unavailable") {
      url.searchParams.delete("docs");
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);
  return (
    <p role="status" className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-text">
      {DOCS_UNAVAILABLE_NOTICE}
    </p>
  );
}
