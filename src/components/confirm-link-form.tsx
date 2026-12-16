import Link from "next/link";
import { confirmEmailLink } from "@/app/auth-actions";

/** `kind` null means the link is missing its token or has a type we do not accept. */
export function ConfirmLinkForm({ kind, token, type }: { kind: "recovery" | "email" | null; token: string; type: string }) {
  if (!kind) {
    return (
      <div className="mx-auto max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight">This link is not valid</h1>
        <p className="mt-2 text-sm text-zinc-500">It may be incomplete. Request a new one from the sign-in page.</p>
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
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight">{reset ? "Reset your password" : "Confirm your email"}</h1>
      <p className="mt-2 text-sm text-zinc-500">
        {reset ? "Continue to choose a new password." : "Continue to finish creating your account."}
      </p>
      <form action={confirmEmailLink} className="mt-6">
        <input type="hidden" name="token_hash" value={token} />
        <input type="hidden" name="type" value={type} />
        <button
          type="submit"
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          Continue
        </button>
      </form>
    </div>
  );
}
