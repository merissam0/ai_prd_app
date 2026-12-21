import Link from "next/link";
import { listPrds } from "@/lib/data";
import { PERSONA_LABELS } from "@/lib/schemas";
import { ui } from "@/lib/ui";

/** The signed-in person's PRDs, or the empty state. Used on the dashboard ("/") and on the PRDs page ("/prds"). */
export async function PrdList() {
  const prds = await listPrds();
  if (prds.length === 0) {
    return (
      <div className={`${ui.card} mt-6 p-8 text-center`}>
        <p className="font-semibold">No PRDs yet</p>
        <p className="mt-1 text-sm text-muted">Paste one to get a first-pass review and start the conversation.</p>
        <Link href="/prds/new" className={`${ui.btn} mt-4`}>
          Add your first PRD
        </Link>
      </div>
    );
  }
  return (
    <ul className="mt-6 space-y-3">
      {prds.map((prd) => (
        <li key={prd.id}>
          <Link
            href={`/prds/${prd.id}`}
            className={`${ui.card} flex items-center justify-between gap-3 px-4 py-3 hover:border-accent`}
          >
            <span className="font-semibold">{prd.title}</span>
            <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
              <span className={ui.pill}>{PERSONA_LABELS[prd.persona]}</span>
              {new Date(prd.created_at).toISOString().slice(0, 10)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
