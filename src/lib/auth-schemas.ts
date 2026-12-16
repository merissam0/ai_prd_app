import { z } from "zod";

/** Rules for choosing a password (sign-up and reset). Sign-in only checks presence: see signInSchema. */
export const passwordRule = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(72, "Password must be at most 72 characters.");

export const forgotPasswordSchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
});

export const newPasswordSchema = z.object({ password: passwordRule });
