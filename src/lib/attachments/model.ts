import "server-only";
import { cacheLife } from "next/cache";
import { configuredModel } from "@/lib/openrouter";

/**
 * Does the configured model accept images? Looked up in OpenRouter's public model list (no key sent,
 * no user data) and cached for hours. If the lookup itself fails we assume yes: the real call then
 * reports a clear error, which is better than wrongly blocking uploads.
 */
export async function modelAcceptsImages(): Promise<boolean> {
  return lookup(configuredModel());
}

async function lookup(model: string): Promise<boolean> {
  "use cache";
  cacheLife("hours");
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return true;
    const body = (await res.json()) as {
      data?: { id: string; architecture?: { input_modalities?: string[] } }[];
    };
    const entry = body.data?.find((m) => m.id === model);
    if (!entry?.architecture?.input_modalities) return true;
    return entry.architecture.input_modalities.includes("image");
  } catch {
    return true;
  }
}
