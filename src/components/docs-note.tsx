import Link from "next/link";
import { countKnowledgeDocs } from "@/lib/data";

/** "N product documents will be used" when the library has documents; with none, a hint that they exist and where to add them. */
export async function DocsNote() {
  const n = await countKnowledgeDocs();
  if (n === 0) {
    return (
      <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent-text">
        Want a sharper review? Add documents about your existing product (specs, architecture notes, earlier PRDs) and the reviewer will check this PRD against
        them.{" "}
        <Link href="/knowledge" className="font-medium underline">
          Add product documents
        </Link>
      </p>
    );
  }
  return (
    <p className="text-xs text-muted">
      {n} product {n === 1 ? "document" : "documents"} will be used when reviewing.{" "}
      <Link href="/knowledge" className="underline hover:text-foreground">
        Manage
      </Link>
    </p>
  );
}
