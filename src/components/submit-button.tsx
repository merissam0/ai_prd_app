"use client";

import { useFormStatus } from "react-dom";
import { ui } from "@/lib/ui";

export function SubmitButton({
  children,
  pendingText,
  disabled = false,
  describedBy,
}: {
  children: React.ReactNode;
  pendingText: string;
  /** Extra reason to keep the button off (for example nothing to submit yet). */
  disabled?: boolean;
  /** id of text that explains the button (for example why it is off). */
  describedBy?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      aria-describedby={describedBy}
      className={ui.btn}
    >
      {pending ? pendingText : children}
    </button>
  );
}
