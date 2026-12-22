"use client";

import { useRef } from "react";
import { IMAGE_MIME_TYPES } from "@/lib/limits";
import { ui } from "@/lib/ui";

/** The attach control under the message box: a button, or the chosen image's thumbnail with a remove button. */
export function ImageAttach({
  previewUrl,
  preparing,
  error,
  disabled,
  onPick,
  onRemove,
}: {
  previewUrl: string | null;
  preparing: boolean;
  error: string | null;
  disabled: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-3">
        <input
          ref={input}
          type="file"
          accept={IMAGE_MIME_TYPES.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-label="Attach an image"
          data-testid="image-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // choosing the same file again must still fire
            if (file) onPick(file);
          }}
        />
        {previewUrl ? (
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local preview (blob URL), nothing to optimise */}
            <img src={previewUrl} alt="Chosen image" className="h-14 w-14 rounded-lg border border-line object-cover" data-testid="image-preview" />
            <button type="button" onClick={onRemove} disabled={disabled} className={ui.btn2} aria-label="Remove the image">
              Remove
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => input.current?.click()} disabled={disabled || preparing} className={ui.btn2}>
            {preparing ? "Preparing image…" : "Attach image"}
          </button>
        )}
      </div>
      {previewUrl && <p className="text-xs text-muted">The image is sent to the AI provider.</p>}
      {error && (
        <p role="alert" className="text-sm text-danger-text" data-testid="image-error">
          {error}
        </p>
      )}
    </div>
  );
}
