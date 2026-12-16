"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "@/app/auth-actions";
import { SubmitButton } from "@/components/submit-button";
import type { FormState } from "@/lib/schemas";

const input =
  "mt-1 w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

export function ForgotPasswordForm({ linkInvalid }: { linkInvalid: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(requestPasswordReset, {});
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight">Reset your password</h1>
      <p className="mt-1 text-sm text-zinc-500">Enter your email and we will send you a link to choose a new password.</p>
      {linkInvalid && !state.notice && (
        <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
          That reset link has expired or was already used. Request a new one below.
        </p>
      )}
      <form action={action} className="mt-6 space-y-4">
        <label className="block text-sm font-medium">
          Email
          <input name="email" type="email" autoComplete="email" required defaultValue={state.values?.email} className={input} />
        </label>
        {state.error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {state.error}
          </p>
        )}
        {state.notice && (
          <p role="status" className="text-sm text-zinc-700 dark:text-zinc-300">
            {state.notice}
          </p>
        )}
        <SubmitButton pendingText="Sending…">Send reset link</SubmitButton>
      </form>
      <p className="mt-6 text-sm text-zinc-500">
        <Link href="/login" className="underline">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
