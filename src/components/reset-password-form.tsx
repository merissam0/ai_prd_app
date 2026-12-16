"use client";

import { useActionState } from "react";
import { updatePassword } from "@/app/auth-actions";
import { PasswordField } from "@/components/password-field";
import { SubmitButton } from "@/components/submit-button";
import type { FormState } from "@/lib/schemas";

export function ResetPasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(updatePassword, {});
  return (
    <div className="mx-auto max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-sm">
      <h1 className="text-2xl font-bold tracking-tight">Choose a new password</h1>
      <p className="mt-1 text-sm text-muted">Use at least 8 characters. You will be signed out of other devices.</p>
      <form action={action} className="mt-6 space-y-4">
        <PasswordField label="New password" autoComplete="new-password" minLength={8} />
        {state.error && (
          <p role="alert" className="text-sm text-danger-text">
            {state.error}
          </p>
        )}
        <SubmitButton pendingText="Saving…">Save new password</SubmitButton>
      </form>
    </div>
  );
}
