"use client";

import { useActionState } from "react";
import { createPrdAction } from "@/app/prds/actions";
import { SubmitButton } from "@/components/submit-button";
import { MAX_PRD_CHARS, MAX_TITLE_CHARS } from "@/lib/limits";
import { PERSONAS, PERSONA_LABELS, type FormState } from "@/lib/schemas";

const field =
  "mt-1 w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700";

export function NewPrdForm() {
  const [state, action] = useActionState<FormState, FormData>(createPrdAction, {});

  return (
    <form action={action} className="mt-6 space-y-4">
      <label className="block text-sm font-medium">
        Title
        <input
          name="title"
          required
          maxLength={MAX_TITLE_CHARS}
          defaultValue={state.values?.title}
          className={field}
        />
      </label>
      <label className="block text-sm font-medium">
        Reviewer lens
        <select name="persona" defaultValue={state.values?.persona ?? "cto"} className={field}>
          {PERSONAS.map((p) => (
            <option key={p} value={p}>
              {PERSONA_LABELS[p]}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium">
        PRD
        <textarea
          name="content"
          required
          rows={16}
          maxLength={MAX_PRD_CHARS}
          defaultValue={state.values?.content}
          placeholder="Paste your PRD here…"
          className={`${field} font-mono`}
        />
      </label>
      {state.error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <SubmitButton pendingText="Reviewing… this can take up to a minute">Get review</SubmitButton>
        <span className="text-xs text-zinc-500">Max {MAX_PRD_CHARS.toLocaleString()} characters.</span>
      </div>
    </form>
  );
}
