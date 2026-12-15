"use client";

import { useActionState } from "react";
import { sendMessageAction } from "@/app/prds/actions";
import { SubmitButton } from "@/components/submit-button";
import { MAX_MESSAGE_CHARS } from "@/lib/limits";
import type { FormState } from "@/lib/schemas";

export function MessageForm({ prdId }: { prdId: string }) {
  const [state, action] = useActionState<FormState, FormData>(sendMessageAction, {});

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="prdId" value={prdId} />
      <textarea
        name="content"
        required
        rows={3}
        maxLength={MAX_MESSAGE_CHARS}
        // Only repopulated after a failed send; a successful send returns no values and clears it.
        defaultValue={state.values?.content}
        key={state.error ? "retry" : "fresh"}
        placeholder="Push back, ask a follow-up, or paste a fix…"
        className="w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
      />
      {state.error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
      <SubmitButton pendingText="Thinking…">Send</SubmitButton>
    </form>
  );
}
