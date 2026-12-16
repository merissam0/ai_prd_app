-- ai_prd_app: PDF attachments (PR B). Run once in the Supabase SQL Editor, after
-- 20261216000000_attachments.sql and 20261216010000_attachment_limits.sql.
-- Limits (keep equal to src/lib/attachments/rules.ts): images 5 MB, 6 per PRD; PDFs 10 MB, 2 per PRD;
-- 20 MB per PRD in total; 100 attachments per user.

-- 1) The bucket now also accepts PDFs (its 10 MB size limit is unchanged).
update storage.buckets
   set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
 where id = 'prd-attachments';

-- 2) Replace the table's image-only CHECK constraints. Two of them were unnamed, so find them by what they
--    check (kind, mime, storage_path) instead of by name. The size and name checks are left alone.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.attachments'::regclass and contype = 'c'
       and (pg_get_constraintdef(oid) ilike '%kind%'
         or pg_get_constraintdef(oid) ilike '%mime%'
         or pg_get_constraintdef(oid) ilike '%storage_path%')
  loop
    execute format('alter table public.attachments drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.attachments
  add constraint attachments_kind_mime_check check (
    (kind = 'image' and mime in ('image/png', 'image/jpeg', 'image/webp'))
    or (kind = 'pdf' and mime = 'application/pdf')
  ),
  -- the path must be exactly {user_id}/{prd_id}/{id}.{png|jpg|webp|pdf}
  add constraint attachments_storage_path_check check (
    storage_path ~ ('^' || user_id::text || '/' || prd_id::text || '/' || id::text || '\.(png|jpg|webp|pdf)$')
  ),
  -- the extension must agree with the kind
  add constraint attachments_path_kind_check check (
    (kind = 'pdf') = (storage_path ~ '\.pdf$')
  );

-- 3) The limits trigger, now per kind.
create or replace function public.enforce_attachment_limits()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  per_prd_images integer;
  per_prd_pdfs   integer;
  per_prd_bytes  bigint;
  per_user_count integer;
begin
  -- One writer at a time per user, so two parallel inserts cannot both slip under a limit.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 1));

  if (new.kind = 'image' and new.size_bytes > 5242880)
     or (new.kind = 'pdf' and new.size_bytes > 10485760) then
    raise exception 'attachment too large' using errcode = 'check_violation';
  end if;

  select count(*) filter (where kind = 'image'),
         count(*) filter (where kind = 'pdf'),
         coalesce(sum(size_bytes), 0)
    into per_prd_images, per_prd_pdfs, per_prd_bytes
    from public.attachments where prd_id = new.prd_id;

  if (new.kind = 'image' and per_prd_images + 1 > 6)
     or (new.kind = 'pdf' and per_prd_pdfs + 1 > 2)
     or per_prd_bytes + new.size_bytes > 20971520 then
    raise exception 'attachment limit reached for this PRD' using errcode = 'check_violation';
  end if;

  select count(*) into per_user_count from public.attachments where user_id = new.user_id;
  if per_user_count + 1 > 100 then
    raise exception 'attachment limit reached for this user' using errcode = 'check_violation';
  end if;

  return new;
end;
$$;
-- The trigger from the previous migration keeps pointing at this function, so it is not recreated.
