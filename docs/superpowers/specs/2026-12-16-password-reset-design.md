# Password reset and show/hide password (design)

**Why:** a user who forgets their password is locked out; passwords are easy to mistype without being able to look.

**Goals:** email reset link via Supabase; eye icon on every password field; no way to learn which emails are registered.
**Added:** sign-up email confirmation code (toggle stays off until deploy; see `AGENTS.md`).
**Non-goals:** changing password while signed in, a custom email provider (deploy task).

**Approaches considered:** (1) PKCE `code` link with `redirectTo` and `exchangeCodeForSession`: needs the same browser that asked for the reset, and the redirect allow-list. (2) token-hash link verified by our own code (chosen; the pattern shown in Supabase's server-side docs, https://supabase.com/docs/guides/auth/passwords), behind a Continue button so email scanners cannot spend the token: works from any browser, the destination is fixed in our code.

**Design:** see "Password reset and password field" in `AGENTS.md`. Pure access rules (`route-access.ts`) and schemas (`auth-schemas.ts`) are unit tested; the rest was checked live in the browser except the email itself (rate-limited sender; needs a real inbox).

**Open for the deploy:** the Site URL must be the Vercel URL (the link is built from it); `http://localhost:3200/**` was also added to the redirect allow-list, which this flow does not use; custom SMTP.
