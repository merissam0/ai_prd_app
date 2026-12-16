-- Atomic daily-cap reservation (fixes the check-then-act race found in code review).
--
-- reserve_ai_reply() counts today's replies and inserts a new ai_usage row in ONE statement block,
-- serialised per user with an advisory lock, so parallel requests cannot all slip under the cap.
-- The app calls it BEFORE the OpenRouter call. A reservation whose AI call then fails still counts
-- as an attempt (there is deliberately no way for a user to delete or refund usage rows).
--
-- The cap lives here, not in a parameter: a caller could otherwise pass a huge cap when invoking
-- the function directly with their own JWT. Keep DAILY_REPLY_CAP in src/lib/limits.ts equal to it
-- (the TypeScript constant only drives the message shown to the user).

-- Token counts are stored on each message. ai_usage rows are insert-only, so they cannot be filled in
-- after the AI call; drop the columns that would always be empty.
alter table public.ai_usage drop column prompt_tokens;
alter table public.ai_usage drop column completion_tokens;

-- Unused since the cap moved to ai_usage (its comment in the init migration is now stale).
drop index if exists public.messages_user_id_created_at_idx;

create or replace function public.reserve_ai_reply(reply_model text default null)
returns boolean
language plpgsql
security invoker            -- runs as the caller, so RLS on ai_usage still applies
set search_path = ''
as $$
declare
  daily_cap constant integer := 40;
  uid       uuid := (select auth.uid());
  day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  used      integer;
begin
  if uid is null then
    return false;
  end if;

  -- one reservation at a time per user; released automatically at the end of the transaction
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));

  select count(*) into used
  from public.ai_usage
  where user_id = uid and created_at >= day_start;

  if used >= daily_cap then
    return false;
  end if;

  insert into public.ai_usage (user_id, model) values (uid, reply_model);
  return true;
end;
$$;

revoke all on function public.reserve_ai_reply(text) from public, anon;
grant execute on function public.reserve_ai_reply(text) to authenticated;
