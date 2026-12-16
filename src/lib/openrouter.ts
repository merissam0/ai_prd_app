import "server-only";
import { z } from "zod";
import { pdfEnginePlugin, type ContentPart } from "@/lib/attachments/parts";
import { MAX_REPLY_TOKENS } from "@/lib/limits";

/** An OpenRouter HTTP failure. Carries only the status: never headers, the key, or the PRD text. */
export class OpenRouterError extends Error {
  constructor(readonly status: number) {
    super(`OpenRouter request failed with status ${status}`);
  }
}

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string | ContentPart[] };

const responseSchema = z.object({
  model: z.string().optional(),
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
  // Tolerant on purpose: the call is already billed, so odd or missing usage must not discard the reply.
  usage: z
    .object({ prompt_tokens: z.number().nullish(), completion_tokens: z.number().nullish() })
    .nullish(),
});

/** Whole, non-negative token count, or null when the provider gave nothing usable. */
function toTokenCount(n: number | null | undefined): number | null {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export type Completion = {
  content: string;
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
};

/**
 * Calls OpenRouter. Server-only: the API key never reaches the browser, and this module
 * cannot be imported from a Client Component (the "server-only" import fails the build).
 */
export function configuredModel(): string {
  const model = process.env.OPENROUTER_MODEL;
  if (!model) throw new Error("Missing OPENROUTER_MODEL");
  return model;
}

export async function chatCompletion(messages: ChatMessage[], options: { pdf?: boolean } = {}): Promise<Completion> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("Missing OPENROUTER_API_KEY");
  const model = configuredModel();

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages,
      max_tokens: MAX_REPLY_TOKENS,
      // Only when a PDF is attached: pin the engine so the paid OCR fallback can never be used silently.
      ...(options.pdf ? { plugins: pdfEnginePlugin() } : {}),
    }),
    signal: AbortSignal.timeout(90_000),
    cache: "no-store",
  });

  if (!res.ok) {
    // Log status only. Never log headers, the key, or the PRD text.
    throw new OpenRouterError(res.status);
  }

  const parsed = responseSchema.parse(await res.json());
  const content = parsed.choices[0].message.content?.trim();
  if (!content) throw new Error("OpenRouter returned an empty reply");

  return {
    content,
    model: parsed.model ?? model,
    promptTokens: toTokenCount(parsed.usage?.prompt_tokens),
    completionTokens: toTokenCount(parsed.usage?.completion_tokens),
  };
}
