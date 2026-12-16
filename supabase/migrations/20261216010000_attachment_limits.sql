-- ai_prd_app: enforce the attachment limits in the database.
-- The app checks the limits before issuing upload links, but rows can also be inserted straight through the
-- API with a user's own session, so the limits must hold here too. Run once in the Supabase SQL Editor,
-- after 20261216000000_attachments.sql.
-- Limits (keep equal to src/lib/attachments/rules.ts): 6 images per PRD, 20 MB per PRD, 100 rows per user, 5 MB per image.

create or replace function public.enforce_attachment_limits()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  per_prd_count  integer;
  per_prd_bytes  bigint;
  per_user_count integer;
begin
  -- One writer at a time per user, so two parallel inserts cannot both slip under a limit.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 1));

  if new.kind = 'image' and new.size_bytes > 5242880 then
    raise exception 'attachment too large' using errcode = 'check_violation';
  end if;

  select count(*), coalesce(sum(size_bytes), 0) into per_prd_count, per_prd_bytes
    from public.attachments where prd_id = new.prd_id;
  if per_prd_count + 1 > 6 or per_prd_bytes + new.size_bytes > 20971520 then
    raise exception 'attachment limit reached for this PRD' using errcode = 'check_violation';
  end if;

  select count(*) into per_user_count from public.attachments where user_id = new.user_id;
  if per_user_count + 1 > 100 then
    raise exception 'attachment limit reached for this user' using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create trigger attachments_enforce_limits
  before insert on public.attachments
  for each row execute function public.enforce_attachment_limits();
