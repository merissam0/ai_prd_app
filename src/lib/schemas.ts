import { z } from "zod";
import { passwordRule } from "@/lib/auth-schemas";
import { MAX_MESSAGE_CHARS, MAX_PRD_CHARS, MAX_TITLE_CHARS } from "@/lib/limits";

// "custom" arrives in a later slice (it needs user_settings).
export const PERSONAS = ["cto", "customer", "engineer"] as const;
export type Persona = (typeof PERSONAS)[number];

export const PERSONA_LABELS: Record<Persona, string> = {
  cto: "Skeptical CTO",
  customer: "Customer",
  engineer: "Engineer",
};

export const credentialsSchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
  password: passwordRule,
});

/** Sign-in checks presence only. Length rules apply when choosing a password, not when using one. */
export const signInSchema = z.object({
  email: z.string().min(1).max(254),
  password: z.string().min(1).max(1000),
});

export const newPrdSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give the PRD a title.")
    .max(MAX_TITLE_CHARS, `Title must be at most ${MAX_TITLE_CHARS} characters.`),
  content: z
    .string()
    .trim()
    .min(1, "Paste your PRD.")
    .max(MAX_PRD_CHARS, `PRD must be at most ${MAX_PRD_CHARS.toLocaleString()} characters.`),
  persona: z.enum(PERSONAS),
});

export const messageSchema = z.object({
  prdId: z.uuid(),
  content: z
    .string()
    .trim()
    .min(1, "Type a message.")
    .max(MAX_MESSAGE_CHARS, `Message must be at most ${MAX_MESSAGE_CHARS.toLocaleString()} characters.`),
});

export type FormState = {
  error?: string;
  /** A non-error message (for example "check your email"), rendered neutrally. */
  notice?: string;
  /** Echoed back so a failed submit doesn't wipe what the user typed. */
  values?: Record<string, string>;
  /** Set when the visitor can ask for the confirmation email again. */
  canResend?: boolean;
  /** Why a review could not run, so the browser can show the right notice after a redirect. */
  reviewCode?: "limit" | "credits" | "unavailable";
};
