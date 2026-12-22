import Link from "next/link";
import { DAILY_REPLY_CAP } from "@/lib/limits";
import { PERSONA_LABELS } from "@/lib/schemas";
import { ui } from "@/lib/ui";

const STEPS = [
  { title: "Paste or upload", text: "Paste a near-final PRD, or choose a PDF and check the extracted text. The PRD is read as text; later you can attach an image to a follow-up." },
  { title: "Get a first-pass review", text: "The opening review lists the biggest gaps first, each with a severity, the passage it is about, and a suggested fix, then the questions to answer before you share." },
  { title: "Add your product context", text: "Optionally add documents about your existing product. The reviewer checks your PRD against them and names the ones it consulted." },
  { title: "Talk it through", text: "Ask follow-ups, share your reasoning, or paste a fix. Choose the reviewer's lens when you add a PRD: " + Object.values(PERSONA_LABELS).join(", ") + "." },
];

/** What signed-out visitors see at "/". No data is read here. */
export function Landing() {
  return (
    <div className="space-y-12">
      <section className="pt-6 text-center">
        <p className={ui.pill}>For product managers</p>
        <h1 className="mx-auto mt-4 max-w-xl text-4xl font-bold tracking-tight sm:text-5xl">
          Stress-test your PRD <span className="bg-gradient-to-br from-accent to-accent-end bg-clip-text text-transparent">before it goes to review</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-muted">
          Paste a mostly complete PRD and talk it through with an AI reviewer that finds the gaps first, so you can answer the likely questions first.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/signup" className={ui.btn}>
            Create your account
          </Link>
          <Link href="/login" className={ui.btn2}>
            Sign in
          </Link>
        </div>
      </section>
      <section aria-label="How it works" className="grid gap-4 sm:grid-cols-2">
        {STEPS.map((s, i) => (
          <div key={s.title} className={`${ui.card} p-5`}>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent-text">{i + 1}</span>
            <h2 className="mt-3 font-semibold">{s.title}</h2>
            <p className="mt-1 text-sm text-muted">{s.text}</p>
          </div>
        ))}
      </section>
      <p className="text-center text-xs text-muted">
        Your PRDs are visible only to your account in the app. Reviews are written by an AI model, so the PRD text is sent to an AI provider to produce them. Up to {DAILY_REPLY_CAP} reviewer replies per day.
      </p>
    </div>
  );
}
