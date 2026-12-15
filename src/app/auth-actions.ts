"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { credentialsSchema, signInSchema, type FormState } from "@/lib/schemas";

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

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp(parsed.data);

  if (error) {
    // Real cause goes to the server log; the user sees a generic message.
    console.error("[auth] signUp failed:", error.code ?? error.status);
    return { error: "Could not create your account. Check your details and try again.", values: { email: parsed.data.email } };
  }
  if (!data.session) {
    // Happens when "Confirm email" is on: no session until the link is clicked.
    return { notice: "Check your email to confirm your account, then sign in.", values: { email: parsed.data.email } };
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

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    console.error("[auth] signIn failed:", error.code ?? error.status);
    return { error: "Invalid email or password.", values: { email: parsed.data.email } };
  }
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
