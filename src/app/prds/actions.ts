"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { removeAllForPrd, requestUploads } from "@/lib/attachments/store";
import { ChatError, replyInThread } from "@/lib/chat";
import { countPrds, createPrd, deletePrd } from "@/lib/data";
import { MAX_PRDS_PER_USER } from "@/lib/limits";
import { fileListSchema, messageSchema, newPrdSchema, type FormState } from "@/lib/schemas";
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

  // Files travel as metadata only; the browser uploads the bytes straight to storage afterwards.
  let files: z.infer<typeof fileListSchema> = [];
  const rawFiles = String(formData.get("files") ?? "");
  if (rawFiles) {
    let json: unknown;
    try {
      json = JSON.parse(rawFiles);
    } catch {
      return { error: "Could not read the attached files. Please choose them again.", values: raw };
    }
    const parsedFiles = fileListSchema.safeParse(json);
    if (!parsedFiles.success) return { error: "Could not read the attached files. Please choose them again.", values: raw };
    files = parsedFiles.data;
  }

  const prdId = await createPrd(parsed.data);

  if (files.length > 0) {
    // With files, the review waits until they are uploaded and checked (the browser then calls
    // requestOpeningReviewAction), so the reviewer sees the mock-ups.
    const slots = await requestUploads(prdId, files);
    if (!slots.ok) {
      await deletePrd(prdId); // nothing was uploaded yet, so don't leave a PRD the user thinks failed
      return { error: slots.error, values: raw };
    }
    return { prdId, uploads: slots.uploads, values: raw };
  }

  // The PRD is saved either way. If the opening review fails, the thread page explains why
  // (via ?review=<code>) and offers a retry.
  let failure: string | null = null;
  try {
    await replyInThread(prdId);
  } catch (err) {
    if (err instanceof ChatError) {
      // The thread page explains "limit" and "unavailable". A brand-new PRD cannot already have a review,
      // so "exists" cannot happen here, and "notfound" would be a race: both read as "try again".
      failure = err.code === "limit" || err.code === "credits" ? err.code : "unavailable";
    } else {
      console.error("[prd] opening review failed:", err);
      failure = "unavailable";
    }
  }
  redirect(failure ? `/prds/${prdId}?review=${failure}` : `/prds/${prdId}`);
}

export async function requestOpeningReviewAction(prdId: string): Promise<FormState> {
  await requireUser();
  if (!z.uuid().safeParse(prdId).success) return { error: "That PRD could not be found." };
  try {
    await replyInThread(prdId);
  } catch (err) {
    // Double-click or second tab: the review is already there. Just show it.
    if (err instanceof ChatError && err.code === "exists") redirect(`/prds/${prdId}`);
    if (err instanceof ChatError) {
      const reviewCode = err.code === "limit" || err.code === "credits" ? err.code : "unavailable";
      return { error: err.userMessage, reviewCode };
    }
    console.error("[prd] opening review failed:", err);
    return { error: "Something went wrong. Please try again." };
  }
  // Redirect (not revalidate) so a stale ?review= notice leaves the URL.
  redirect(`/prds/${prdId}`);
}

export async function sendMessageAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const raw = { prdId: String(formData.get("prdId") ?? ""), content: String(formData.get("content") ?? "") };
  const parsed = messageSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: { content: raw.content } };

  try {
    await replyInThread(parsed.data.prdId, parsed.data.content);
  } catch (err) {
    if (err instanceof ChatError) return { error: err.userMessage, values: { content: raw.content } };
    console.error("[chat] send failed:", err);
    return { error: "Something went wrong. Please try again.", values: { content: raw.content } };
  }
  revalidatePath(`/prds/${parsed.data.prdId}`);
  return {};
}

export async function deletePrdAction(formData: FormData) {
  await requireUser();
  const id = z.uuid().safeParse(formData.get("prdId"));
  if (id.success) {
    // Files first: rows vanish with the PRD, but storage objects would be left behind with nothing to find them by.
    await removeAllForPrd(id.data);
    await deletePrd(id.data);
  }
  redirect("/");
}
