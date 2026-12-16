import { z } from "zod";
import { MAX_IMAGES_PER_PRD, MAX_PDFS_PER_PRD } from "@/lib/attachments/rules";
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
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(72, "Password must be at most 72 characters."),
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

/** What the browser says about a file it wants to upload. The server re-checks the real bytes later. */
export const fileMetaSchema = z.object({
  name: z.string().min(1).max(1000),
  type: z.string().max(100),
  size: z.number().int().min(0).max(1_000_000_000),
});
export const fileListSchema = z.array(fileMetaSchema).max(MAX_IMAGES_PER_PRD + MAX_PDFS_PER_PRD + 1); // +1 so the rules, not zod, explain going over

export type UploadSlotState = { attachmentId: string; name: string; signedUrl: string };

export type FormState = {
  error?: string;
  /** A non-error message (for example "check your email"), rendered neutrally. */
  notice?: string;
  /** Echoed back so a failed submit doesn't wipe what the user typed. */
  values?: Record<string, string>;
  /** Set when a new PRD was created with files: the browser uploads them, then asks for the review. */
  prdId?: string;
  uploads?: UploadSlotState[];
  /** Why a review could not run, so the browser can show the right notice after a redirect. */
  reviewCode?: "limit" | "credits" | "unavailable";
};
