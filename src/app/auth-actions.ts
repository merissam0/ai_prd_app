"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { forgotPasswordSchema, newPasswordSchema } from "@/lib/auth-schemas";
import { classifySignInError, confirmLink, isPlausibleTokenHash } from "@/lib/auth-links";
import { CAPTCHA_FAILED_MESSAGE, captchaOptions, captchaProblem, isCaptchaFailure } from "@/lib/captcha";
import { credentialsSchema, signInSchema, type FormState } from "@/lib/schemas";

/** True when this deployment has a Turnstile site key (the widget is shown and a token is expected). */
function captchaOn() {
  return Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
}

function parseCredentials(formData: FormData) {
  return credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
}

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseCredentials(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message, values: { email: String(formData.get("email") ?? "") } };
  }

  const wait = captchaProblem(formData, captchaOn());
  if (wait) return { error: wait, values: { email: parsed.data.email } };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: captchaOptions(formData, captchaOn()),
  });

  if (error) {
    // Real cause goes to the server log; the user sees a generic message.
    console.error("[auth] signUp failed:", error.code ?? error.status);
    if (isCaptchaFailure(error.code)) return { error: CAPTCHA_FAILED_MESSAGE, values: { email: parsed.data.email } };
    return { error: "Could not create your account. Check your details and try again.", values: { email: parsed.data.email } };
  }
  if (!data.session) {
    // Happens when "Confirm email" is on: no session until the link is clicked.
    return {
      notice: `We sent a confirmation link to ${parsed.data.email}. Open it to finish creating your account.`,
      canResend: true,
      values: { email: parsed.data.email },
    };
  }
  redirect("/");
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: "Invalid email or password.", values: { email: String(formData.get("email") ?? "") } };
  }

  const wait = captchaProblem(formData, captchaOn());
  if (wait) return { error: wait, values: { email: parsed.data.email } };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    ...parsed.data,
    options: captchaOptions(formData, captchaOn()),
  });
  if (error) {
    console.error("[auth] signIn failed:", error.code ?? error.status);
    // A refused CAPTCHA token says nothing about the account, so it must not read as "wrong password".
    if (isCaptchaFailure(error.code)) return { error: CAPTCHA_FAILED_MESSAGE, values: { email: parsed.data.email } };
    // As far as we know Supabase checks the password first, so this appears only to someone who knows it
    // (unverified: confirm when "Confirm email" is switched on).
    if (classifySignInError(error.code) === "unconfirmed") {
      return {
        error: "Please confirm your email first. Open the link we sent you, or request a new one.",
        canResend: true,
        values: { email: parsed.data.email },
      };
    }
    return { error: "Invalid email or password.", values: { email: parsed.data.email } };
  }
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/**
 * Sends the reset email. The answer never says whether the address has an account, so this form cannot be
 * used to find out who is registered. The email's link (see the "Reset Password" template in Supabase) points
 * at /auth/confirm.
 */
export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "");
  const parsed = forgotPasswordSchema.safeParse({ email });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: { email } };

  const wait = captchaProblem(formData, captchaOn());
  if (wait) return { error: wait, values: { email: parsed.data.email } };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, captchaOptions(formData, captchaOn()));
  if (error) {
    // Logged by code only. A failure (for example the email rate limit) must not look different to the visitor
    // from a success, or it would reveal which addresses exist.
    console.error("[auth] resetPasswordForEmail failed:", error.code ?? error.status);
    // Safe to tell the visitor: it does not depend on whether the address has an account.
    if (isCaptchaFailure(error.code)) return { error: CAPTCHA_FAILED_MESSAGE, values: { email: parsed.data.email } };
  }
  return {
    notice: "If that email has an account, we've sent a link to reset the password. It can take a few minutes to arrive.",
    values: { email: parsed.data.email },
  };
}

/** Sets the new password for the recovery session that /auth/confirm created. */
export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({ password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser(); // checks with the server, like requireUser()
  if (!data.user) {
    return { error: "This reset link has expired or was already used. Request a new one." };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    console.error("[auth] updateUser (password) failed:", error.code ?? error.status);
    if (error.code === "same_password") return { error: "Choose a password that is different from your current one." };
    if (error.code === "weak_password") return { error: "That password is too easy to guess. Try a longer one." };
    return { error: "Could not change your password. Request a new reset link and try again." };
  }
  // Anyone else signed in with the old password (another browser, a stolen session) is signed out.
  const { error: others } = await supabase.auth.signOut({ scope: "others" });
  if (others) console.error("[auth] sign-out of other sessions failed:", others.code ?? others.status);
  redirect("/");
}

/** Sends the sign-up confirmation email again. Like the reset form, the answer is the same whatever the address. */
export async function resendConfirmation(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "");
  const parsed = forgotPasswordSchema.safeParse({ email });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const wait = captchaProblem(formData, captchaOn());
  if (wait) return { error: wait };

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: captchaOptions(formData, captchaOn()),
  });
  if (error) {
    console.error("[auth] resend confirmation failed:", error.code ?? error.status);
    if (isCaptchaFailure(error.code)) return { error: CAPTCHA_FAILED_MESSAGE };
  }
  return { notice: "If that account still needs confirming, we've sent a new link." };
}

/**
 * Uses the one-time token from an emailed link (reached through the button on /auth/confirm). Only password-reset
 * and sign-up links are accepted, and the destinations are fixed in confirmLink, so this is not an open redirect.
 */
export async function confirmEmailLink(formData: FormData) {
  const tokenHash = String(formData.get("token_hash") ?? "");
  const link = confirmLink(String(formData.get("type") ?? ""));
  if (!link || !isPlausibleTokenHash(tokenHash)) redirect(link?.failure ?? "/login?link=invalid");

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: link.type, token_hash: tokenHash });
  if (error) {
    console.error("[auth] emailed link failed:", link.type, error.code ?? error.status);
    redirect(link.failure);
  }
  redirect(link.success);
}
