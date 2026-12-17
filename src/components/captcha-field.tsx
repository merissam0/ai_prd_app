"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { useEffect, useRef } from "react";

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

/**
 * The Cloudflare Turnstile widget. Put it inside a <form>: Cloudflare adds the one-time token to the form
 * (see CAPTCHA_FIELD in src/lib/captcha.ts) and the Server Action forwards it to Supabase.
 * Renders nothing when no site key is configured, so local development and the dev project are unchanged.
 *
 * A token works once. `resetKey` should change after every submit (pass the form's action state): the widget
 * is then reset and fetches a fresh token, so a second attempt after a typo does not fail on a used one.
 */
export function CaptchaField({ resetKey }: { resetKey?: unknown }) {
  const widget = useRef<TurnstileInstance | null>(null);

  useEffect(() => {
    widget.current?.reset();
  }, [resetKey]);

  if (!SITE_KEY) return null;
  return (
    <Turnstile
      ref={widget}
      siteKey={SITE_KEY}
      options={{ size: "flexible", theme: "auto", refreshExpired: "auto" }}
    />
  );
}
