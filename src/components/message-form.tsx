"use client";

import { useActionState, useState } from "react";
import { sendMessageAction } from "@/app/prds/actions";
import { SubmitButton } from "@/components/submit-button";
import { MAX_MESSAGE_CHARS } from "@/lib/limits";
import type { FormState } from "@/lib/schemas";

/** One-click ways to start the conversation. They fill the box; the user still presses Send. */
const STARTERS = ["Which gap should I fix first?", "Rewrite the weakest section for me.", "What did this review miss?"];

export function MessageForm({ prdId, showStarters = false }: { prdId: string; showStarters?: boolean }) {
  const [text, setText] = useState("");
  const [state, action] = useActionState<FormState, FormData>(async (prev, formData) => {
    const result = await sendMessageAction(prev, formData);
    if (!result.error) setText(""); // sent: clear the box. After an error the text stays so nothing is lost.
    return result;
  }, {});

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="prdId" value={prdId} />
      {showStarters && (
        <div className="flex flex-wrap gap-2" aria-label="Conversation starters">
          {STARTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setText(s)}
              className="rounded-full border border-zinc-300 px-3 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <textarea
        name="content"
        required
        rows={3}
        maxLength={MAX_MESSAGE_CHARS}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Ask a question, share your thinking, or paste a fix…"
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
