"use client";

import { useActionState, useState } from "react";
import { sendMessageAction } from "@/app/prds/actions";
import { SubmitButton } from "@/components/submit-button";
import { MAX_MESSAGE_CHARS } from "@/lib/limits";
import type { FormState } from "@/lib/schemas";
import { ui } from "@/lib/ui";

/** One-click ways to start the conversation. They fill the box; the user still presses Send. */
const STARTERS = ["Which gap should I fix first?", "Rewrite the weakest section for me.", "What did this review miss?"];

export function MessageForm({ prdId, showStarters = false }: { prdId: string; showStarters?: boolean }) {
  const [text, setText] = useState("");
  const [state, action] = useActionState<FormState, FormData>(async (prev, formData) => {
    const sent = String(formData.get("content") ?? "");
    const result = await sendMessageAction(prev, formData);
    // Sent: clear the box, unless the user already started typing something new while the reply was coming.
    // After an error the text stays so nothing is lost.
    if (!result.error) setText((current) => (current === sent ? "" : current));
    return result;
  }, {});

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="prdId" value={prdId} />
      {showStarters && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Conversation starters">
          {STARTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setText(s)}
              // Never overwrite what the user has typed: the chips wait until the box is empty again.
              disabled={text.trim().length > 0}
              className={ui.chip}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <textarea
        name="content"
        aria-label="Your message"
        required
        rows={3}
        maxLength={MAX_MESSAGE_CHARS}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Ask a question, share your thinking, or paste a fix…"
        className={ui.input}
      />
      {state.error && (
        <p role="alert" className="text-sm text-danger-text">
          {state.error}
        </p>
      )}
      <SubmitButton pendingText="Thinking…">Send</SubmitButton>
    </form>
  );
}
