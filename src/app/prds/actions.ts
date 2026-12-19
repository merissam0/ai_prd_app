"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { countPrds, createPrd, deletePrd } from "@/lib/data";
import { MAX_PRDS_PER_USER } from "@/lib/limits";
import { newPrdSchema, type FormState } from "@/lib/schemas";
import { z } from "zod";

// Every action re-checks the session itself. Server Actions are public POST endpoints,
// so we never rely on the page (or the proxy) having been visited first.

export async function createPrdAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const raw = {
    title: String(formData.get("title") ?? ""),
    content: String(formData.get("content") ?? ""),
    persona: String(formData.get("persona") ?? ""),
  };
  const parsed = newPrdSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: raw };

  if ((await countPrds()) >= MAX_PRDS_PER_USER) {
    return { error: `You can keep up to ${MAX_PRDS_PER_USER} PRDs. Delete one to add another.`, values: raw };
  }

  const prdId = await createPrd(parsed.data);

  // The PRD is saved. The opening review is streamed by the thread page itself (?start=1 starts it), so the user
  // sees it being written instead of waiting on this form.
  redirect(`/prds/${prdId}?start=1`);
}

export async function deletePrdAction(formData: FormData) {
  await requireUser();
  const id = z.uuid().safeParse(formData.get("prdId"));
  if (id.success) {
    await deletePrd(id.data);
  }
  redirect("/");
}
