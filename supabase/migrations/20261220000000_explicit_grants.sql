-- Explicit table privileges for the signed-in role (`authenticated`).
--
-- Why: a Postgres role needs a table-level privilege BEFORE row level security is even consulted. Older Supabase
-- projects granted every privilege on new public tables to `authenticated` automatically; a newer project does
-- not, so signed-in users got "permission denied for table" (error 42501) on every query while RLS was fine.
-- Relying on that default was also wider than needed (it includes TRUNCATE, which RLS does not govern).
--
-- This grants exactly what the owner-scoped policies already allow, no more. Safe to run on a project that
-- already has the default grants (it replaces them) and on one that has none. Re-running changes nothing.
-- `anon` keeps no access (revoked in the earlier migrations).

revoke all on public.prds, public.prd_versions, public.messages, public.user_settings, public.ai_usage from authenticated;

grant select, insert, update, delete on public.prds           to authenticated;
grant select, insert, delete         on public.prd_versions   to authenticated;
grant select, insert, delete         on public.messages       to authenticated;
grant select, insert, update, delete on public.user_settings  to authenticated;
grant select, insert                 on public.ai_usage       to authenticated;
