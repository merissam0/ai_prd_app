import Link from "next/link";
import { confirmEmailLink } from "@/app/auth-actions";
import { ui } from "@/lib/ui";

/** `kind` null means the link is missing its token or has a type we do not accept. */
export function ConfirmLinkForm({
  kind,
  token,
  type,
  signedInAs = null,
}: {
  kind: "recovery" | "email" | null;
  token: string;
  type: string;
  signedInAs?: string | null;
}) {
  if (!kind) {
    return (
      <div className="mx-auto max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-sm">
        <h1 className="text-2xl font-bold tracking-tight">This link is not valid</h1>
        <p className="mt-2 text-sm text-muted">It may be incomplete. Request a new one from the sign-in page.</p>
        <p className="mt-6 text-sm">
          <Link href="/login" className="underline">
            Go to sign in
          </Link>
        </p>
      </div>
    );
  }
  const reset = kind === "recovery";
  return (
    <div className="mx-auto max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-sm">
      <h1 className="text-2xl font-bold tracking-tight">{reset ? "Reset your password" : "Confirm your email"}</h1>
      <p className="mt-2 text-sm text-muted">
        {reset ? "Continue to choose a new password." : "Continue to finish creating your account."}
      </p>
      {signedInAs && (
        <p role="note" className="mt-3 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-text">
          You are signed in as {signedInAs}. Continuing replaces this session with the one this link belongs to. Only continue if you asked for this email.
        </p>
      )}
      <form action={confirmEmailLink} className="mt-6">
        <input type="hidden" name="token_hash" value={token} />
        <input type="hidden" name="type" value={type} />
        <button
          type="submit"
          className={ui.btn}
        >
          Continue
        </button>
      </form>
    </div>
  );
}
