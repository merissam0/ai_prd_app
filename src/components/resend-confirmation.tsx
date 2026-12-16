"use client";

import { useActionState } from "react";
import { resendConfirmation } from "@/app/auth-actions";
import type { FormState } from "@/lib/schemas";

export function ResendConfirmation({ email }: { email: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(resendConfirmation, {});
  return (
    <form action={action} className="text-sm">
      <input type="hidden" name="email" value={email} />
      <button type="submit" disabled={pending} className="underline disabled:opacity-60">
        {pending ? "Sending…" : "Resend confirmation email"}
      </button>
      {state.error && (
        <p role="alert" className="mt-2 text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
      {state.notice && (
        <p role="status" className="mt-2 text-zinc-700 dark:text-zinc-300">
          {state.notice}
        </p>
      )}
    </form>
  );
}
