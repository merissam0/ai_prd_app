import { Suspense } from "react";
import { ConfirmLinkForm } from "@/components/confirm-link-form";
import { confirmLink } from "@/lib/auth-links";
import { createClient } from "@/lib/supabase/server";

/**
 * Where emailed links land (password reset, sign-up confirmation). The page itself does nothing with the token:
 * the visitor presses a button, and only then does a Server Action use it. Opening the link must not spend the
 * one-time token, because email security scanners and link previews open links before the person does.
 */
export default function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  return (
    <Suspense fallback={null}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/auth/confirm">["searchParams"] }) {
  const { token_hash, type } = await searchParams;
  const link = typeof type === "string" ? confirmLink(type) : null;
  const token = typeof token_hash === "string" ? token_hash : "";
  if (!link || !token) return <ConfirmLinkForm kind={null} token="" type="" />;
  // A link someone else sent you would swap your session for theirs when you press Continue, so say who you are now.
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return <ConfirmLinkForm kind={link.type} token={token} type={link.type} signedInAs={data.user?.email ?? null} />;
}
