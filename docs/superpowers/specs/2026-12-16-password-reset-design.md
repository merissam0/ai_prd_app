# Password reset and show/hide password (design)

**Why:** a user who forgets their password is locked out; passwords are easy to mistype without being able to look.

**Goals:** email reset link via Supabase; eye icon on every password field; no way to learn which emails are registered.
**Added:** sign-up email confirmation code (toggle stays off until deploy; see `AGENTS.md`).
**Non-goals:** changing password while signed in, a custom email provider (deploy task).

**Approaches considered:** (1) PKCE `code` link with `redirectTo` and `exchangeCodeForSession`: needs the same browser that asked for the reset, and the redirect allow-list. (2) token-hash link verified by our own route (chosen, Supabase's recommended server-side pattern per its docs): works from any browser, the destination is fixed in our code.

**Design:** see "Password reset and password field" in `AGENTS.md`. Pure access rules (`route-access.ts`) and schemas (`auth-schemas.ts`) are unit tested; the rest was checked live in the browser except the email itself (rate-limited sender; needs a real inbox).

**Open for the deploy:** Site URL and (if redirects are ever used) the allow-list must include the Vercel URL; custom SMTP.
