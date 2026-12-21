"use client";

import { useFormStatus } from "react-dom";
import { ui } from "@/lib/ui";

export function SubmitButton({
  children,
  pendingText,
  disabled = false,
}: {
  children: React.ReactNode;
  pendingText: string;
  /** Extra reason to keep the button off (for example nothing to submit yet). */
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className={ui.btn}
    >
      {pending ? pendingText : children}
    </button>
  );
}
