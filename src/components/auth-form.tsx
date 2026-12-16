"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn, signUp } from "@/app/auth-actions";
import { ResendConfirmation } from "@/components/resend-confirmation";
import { PasswordField } from "@/components/password-field";
import { SubmitButton } from "@/components/submit-button";
import type { FormState } from "@/lib/schemas";

const input =
  "mt-1 w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

export function AuthForm({ mode, linkInvalid = false }: { mode: "signin" | "signup"; linkInvalid?: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(
    mode === "signin" ? signIn : signUp,
    {},
  );
  const isSignIn = mode === "signin";

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-semibold tracking-tight">
        {isSignIn ? "Sign in" : "Create your account"}
      </h1>
      {linkInvalid && !state.error && (
        <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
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
            <Link href="/forgot-password" className="text-zinc-500 underline">
              Forgot password?
            </Link>
          </p>
        )}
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
        <SubmitButton pendingText={isSignIn ? "Signing in…" : "Creating account…"}>
          {isSignIn ? "Sign in" : "Sign up"}
        </SubmitButton>
      </form>
      {state.canResend && state.values?.email && (
        <div className="mt-4">
          <ResendConfirmation email={state.values.email} />
        </div>
      )}
      <p className="mt-6 text-sm text-zinc-500">
        {isSignIn ? "New here? " : "Already have an account? "}
        <Link href={isSignIn ? "/signup" : "/login"} className="underline">
          {isSignIn ? "Create an account" : "Sign in"}
        </Link>
      </p>
    </div>
  );
}
