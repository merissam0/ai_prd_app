import "server-only";
import { z } from "zod";
import { MAX_REPLY_TOKENS } from "@/lib/limits";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

const responseSchema = z.object({
  model: z.string().optional(),
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
  usage: z
    .object({ prompt_tokens: z.number().int(), completion_tokens: z.number().int() })
    .optional(),
});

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
export async function chatCompletion(messages: ChatMessage[]): Promise<Completion> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = process.env.OPENROUTER_MODEL;
  if (!apiKey || !model) {
    throw new Error("Missing OPENROUTER_API_KEY or OPENROUTER_MODEL");
  }

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model, messages, max_tokens: MAX_REPLY_TOKENS }),
    signal: AbortSignal.timeout(90_000),
    cache: "no-store",
  });

  if (!res.ok) {
    // Log status only. Never log headers, the key, or the PRD text.
    throw new Error(`OpenRouter request failed with status ${res.status}`);
  }

  const parsed = responseSchema.parse(await res.json());
  const content = parsed.choices[0].message.content?.trim();
  if (!content) throw new Error("OpenRouter returned an empty reply");

  return {
    content,
    model: parsed.model ?? model,
    promptTokens: parsed.usage?.prompt_tokens ?? null,
    completionTokens: parsed.usage?.completion_tokens ?? null,
  };
}
