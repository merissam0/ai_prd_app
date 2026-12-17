-- Limits that must hold even when the app is bypassed.
--
-- The 50-PRD cap and the 4,000-character message limit used to live only in the app (src/lib/limits.ts). Anyone with an
-- account has their own JWT and the public publishable key, and can call /rest/v1 directly, where only row-level
-- security and CHECK constraints apply. Found by the Supabase security scan.

-- 1) At most 50 PRDs per user, counted under a per-user lock so parallel inserts cannot slip past it.
--    Keep MAX_PRDS_PER_USER in src/lib/limits.ts equal to the 50 below (the app checks first to show a friendly message).
create or replace function public.enforce_prd_limit()
returns trigger
language plpgsql
security invoker            -- counts as the caller, so RLS still applies; a user only counts their own PRDs
set search_path = ''
as $$
declare
  max_prds constant integer := 50;
begin
  perform pg_advisory_xact_lock(hashtextextended('prd_limit:' || new.user_id::text, 0));
  if (select count(*) from public.prds where user_id = new.user_id) >= max_prds then
    raise exception 'PRD limit reached' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_prd_limit() from public, anon, authenticated;

create trigger prds_enforce_limit
  before insert on public.prds
  for each row execute function public.enforce_prd_limit();

-- 2) A message the user writes is at most 4,000 characters (assistant replies keep the 40,000-character column limit).
--    Keep MAX_MESSAGE_CHARS in src/lib/limits.ts equal to the 4000 below.
alter table public.messages
  add constraint messages_user_content_max check (role <> 'user' or char_length(content) <= 4000);
