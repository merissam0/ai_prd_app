-- ai_prd_app: image attachments (PR A of the attachments feature)
-- Adds: private storage bucket `prd-attachments`, owner-only storage policies,
-- and the `attachments` table. Run once in the Supabase SQL Editor, after the earlier migrations.
-- PDF support (PR B) will extend the bucket's allowed types and the `kind` check in a later migration.

-- ---------------------------------------------------------------------------
-- Bucket: private, 10 MB hard limit, images only. The database enforces this
-- even if the app code is wrong or bypassed.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'prd-attachments', 'prd-attachments', false, 10485760,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- attachments: one row per file. Immutable (no update policy).
-- The object path is {user_id}/{prd_id}/{id}.{ext}; the check below makes the
-- database refuse any row whose path does not follow that shape, so a path can
-- never point into another user's folder.
-- There is deliberately NO "validated" column: a user can write their own rows
-- through the API, so such a flag could be forged. The app re-checks the file's
-- real bytes every time it serves or uses a file.
-- ---------------------------------------------------------------------------
create table public.attachments (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  prd_id        uuid not null,
  kind          text not null check (kind = 'image'),
  mime          text not null check (mime in ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes    integer not null check (size_bytes between 12 and 10485760),
  original_name text not null check (char_length(original_name) between 1 and 200),
  storage_path  text not null unique,
  created_at    timestamptz not null default now(),
  -- the PRD must belong to the same user as this attachment
  foreign key (prd_id, user_id) references public.prds (id, user_id) on delete cascade,
  -- the path must be exactly {user_id}/{prd_id}/{id}.{png|jpg|webp}
  check (storage_path ~ ('^' || user_id::text || '/' || prd_id::text || '/' || id::text || '\.(png|jpg|webp)$'))
);
create index attachments_user_id_idx on public.attachments (user_id);
create index attachments_prd_id_idx on public.attachments (prd_id);

alter table public.attachments enable row level security;
revoke all on public.attachments from anon;

create policy "attachments_select_own" on public.attachments
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "attachments_insert_own" on public.attachments
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "attachments_delete_own" on public.attachments
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Storage policies on storage.objects (RLS is already enabled there by Supabase).
-- Owner folder only; no update policy, so an uploaded object cannot be replaced.
-- Insert additionally requires the attachment row to exist, so every object
-- went through the app's count and size limits first.
-- ---------------------------------------------------------------------------
create policy "attachments_objects_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'prd-attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "attachments_objects_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'prd-attachments'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.attachments a
      where a.storage_path = name and a.user_id = (select auth.uid())
    )
  );

create policy "attachments_objects_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'prd-attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
