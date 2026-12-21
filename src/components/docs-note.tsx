import Link from "next/link";
import { countKnowledgeDocs } from "@/lib/data";

/** "N product documents will be used": shown only when the library has documents, so nobody is surprised or unsure. */
export async function DocsNote() {
  const n = await countKnowledgeDocs();
  if (n === 0) return null;
  return (
    <p className="text-xs text-muted">
      {n} product {n === 1 ? "document" : "documents"} will be used when reviewing.{" "}
      <Link href="/knowledge" className="underline hover:text-foreground">
        Manage
      </Link>
    </p>
  );
}
