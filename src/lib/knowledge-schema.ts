// Validation for adding a product document. Relative imports only, so plain Node can unit test it.
import { z } from "zod";
import { MAX_DOC_CHARS, MAX_DOC_TITLE_CHARS, MIN_DOC_CHARS } from "./limits.ts";

export const knowledgeDocSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give the document a title.")
    .max(MAX_DOC_TITLE_CHARS, `Title must be at most ${MAX_DOC_TITLE_CHARS} characters.`),
  content: z
    .string()
    .trim()
    .min(MIN_DOC_CHARS, `A document needs at least ${MIN_DOC_CHARS} characters of text.`)
    .superRefine((value, ctx) => {
      if (value.length > MAX_DOC_CHARS) {
        ctx.addIssue({
          code: "custom",
          message: `This document is ${(value.length - MAX_DOC_CHARS).toLocaleString("en-US")} characters over the ${MAX_DOC_CHARS.toLocaleString("en-US")} limit. Split it into two documents.`,
        });
      }
    }),
});
