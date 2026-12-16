"use client";

import { useActionState } from "react";
import { updatePassword } from "@/app/auth-actions";
import { PasswordField } from "@/components/password-field";
import { SubmitButton } from "@/components/submit-button";
import type { FormState } from "@/lib/schemas";

export function ResetPasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(updatePassword, {});
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
      <p className="mt-1 text-sm text-zinc-500">Use at least 8 characters. You will be signed out of other devices.</p>
      <form action={action} className="mt-6 space-y-4">
        <PasswordField label="New password" autoComplete="new-password" minLength={8} />
        {state.error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {state.error}
          </p>
        )}
        <SubmitButton pendingText="Saving…">Save new password</SubmitButton>
      </form>
    </div>
  );
}
