"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "@/app/auth-actions";
import { CaptchaField } from "@/components/captcha-field";
import { SubmitButton } from "@/components/submit-button";
import type { FormState } from "@/lib/schemas";
import { ui } from "@/lib/ui";

const input = `mt-1 ${ui.input}`;

export function ForgotPasswordForm({ linkInvalid }: { linkInvalid: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(requestPasswordReset, {});
  return (
    <div className="mx-auto max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-sm">
      <h1 className="text-2xl font-bold tracking-tight">Reset your password</h1>
      <p className="mt-1 text-sm text-muted">Enter your email and we will send you a link to choose a new password.</p>
      {linkInvalid && !state.notice && (
        <p role="alert" className="mt-4 text-sm text-danger-text">
          That reset link has expired or was already used. Request a new one below.
        </p>
      )}
      <form action={action} className="mt-6 space-y-4">
        <label className="block text-sm font-medium">
          Email
          <input name="email" type="email" autoComplete="email" required defaultValue={state.values?.email} className={input} />
        </label>
        <CaptchaField resetKey={state} />
        {state.error && (
          <p role="alert" className="text-sm text-danger-text">
            {state.error}
          </p>
        )}
        {state.notice && (
          <p role="status" className="text-sm text-foreground">
            {state.notice}
          </p>
        )}
        <SubmitButton pendingText="Sending…">Send reset link</SubmitButton>
      </form>
      <p className="mt-6 text-sm text-muted">
        <Link href="/login" className="underline">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
