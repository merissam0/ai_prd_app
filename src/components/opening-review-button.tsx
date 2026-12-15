"use client";

import { useActionState } from "react";
import { requestOpeningReviewAction } from "@/app/prds/actions";
import { SubmitButton } from "@/components/submit-button";
import type { FormState } from "@/lib/schemas";

/** Shown when a PRD has no messages yet (for example, the first review failed). */
export function OpeningReviewButton({ prdId }: { prdId: string }) {
  const [state, action] = useActionState<FormState, FormData>(
    () => requestOpeningReviewAction(prdId),
    {},
  );
  return (
    <form action={action} className="space-y-2">
      <p className="text-sm text-zinc-500">No review yet.</p>
      {state.error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
      <SubmitButton pendingText="Reviewing…">Run opening review</SubmitButton>
    </form>
  );
}
