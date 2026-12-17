"use client";

import { useFormStatus } from "react-dom";
import { ui } from "@/lib/ui";

export function SubmitButton({
  children,
  pendingText,
}: {
  children: React.ReactNode;
  pendingText: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={ui.btn}
    >
      {pending ? pendingText : children}
    </button>
  );
}
