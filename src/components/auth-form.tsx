"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn, signUp } from "@/app/auth-actions";
import { CaptchaField } from "@/components/captcha-field";
import { ResendConfirmation } from "@/components/resend-confirmation";
import { PasswordField } from "@/components/password-field";
import { SubmitButton } from "@/components/submit-button";
import type { FormState } from "@/lib/schemas";
import { ui } from "@/lib/ui";

const input = `mt-1 ${ui.input}`;

export function AuthForm({ mode, linkInvalid = false }: { mode: "signin" | "signup"; linkInvalid?: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(
    mode === "signin" ? signIn : signUp,
    {},
  );
  const isSignIn = mode === "signin";

  return (
    <div className="mx-auto max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-sm">
      <h1 className="text-2xl font-bold tracking-tight">
        {isSignIn ? "Sign in" : "Create your account"}
      </h1>
      {linkInvalid && !state.error && (
        <p role="alert" className="mt-4 text-sm text-danger-text">
          That confirmation link has expired or was already used. Sign in, and we can send a new one if your email still needs confirming.
        </p>
      )}
      <form action={action} className="mt-6 space-y-4">
        <label className="block text-sm font-medium">
          Email
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={state.values?.email}
            className={input}
          />
        </label>
        <PasswordField
          label="Password"
          autoComplete={isSignIn ? "current-password" : "new-password"}
          minLength={isSignIn ? undefined : 8}
        />
        {isSignIn && (
          <p className="-mt-2 text-sm">
            <Link href="/forgot-password" className="text-accent-text underline">
              Forgot password?
            </Link>
          </p>
        )}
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
        <SubmitButton pendingText={isSignIn ? "Signing in…" : "Creating account…"}>
          {isSignIn ? "Sign in" : "Sign up"}
        </SubmitButton>
      </form>
      {state.canResend && state.values?.email && (
        <div className="mt-4">
          <ResendConfirmation email={state.values.email} />
        </div>
      )}
      <p className="mt-6 text-sm text-muted">
        {isSignIn ? "New here? " : "Already have an account? "}
        <Link href={isSignIn ? "/signup" : "/login"} className="underline">
          {isSignIn ? "Create an account" : "Sign in"}
        </Link>
      </p>
    </div>
  );
}
