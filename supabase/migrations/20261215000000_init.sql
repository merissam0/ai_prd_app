-- ai_prd_app: initial schema
-- Tables: prds, prd_versions, messages, user_settings
-- Every table has RLS enabled, owner-scoped policies `to authenticated`,
-- and an index on user_id. Run once in the Supabase SQL Editor.

-- ---------------------------------------------------------------------------
-- prds: one row per PRD (= one chat thread)
-- ---------------------------------------------------------------------------
create table public.prds (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  persona     text not null default 'cto'
              check (persona in ('cto', 'customer', 'engineer', 'custom')),
  created_at  timestamptz not null default now(),
  -- lets child tables prove "same owner" with a composite foreign key
  unique (id, user_id)
);
create index prds_user_id_idx on public.prds (user_id);

-- ---------------------------------------------------------------------------
-- prd_versions: pasted PRD text, version_number increments per PRD
-- Immutable (no update policy): a revision is a new row.
-- ---------------------------------------------------------------------------
create table public.prd_versions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  prd_id          uuid not null,
  version_number  integer not null check (version_number >= 1),
  content         text not null check (char_length(content) between 1 and 40000),
  created_at      timestamptz not null default now(),
  unique (id, user_id),
  unique (prd_id, version_number),
  -- the PRD must belong to the same user as this version
  foreign key (prd_id, user_id) references public.prds (id, user_id) on delete cascade
);
create index prd_versions_user_id_idx on public.prd_versions (user_id);
create index prd_versions_prd_id_idx on public.prd_versions (prd_id);

-- ---------------------------------------------------------------------------
-- messages: the chat history. Immutable (no update policy).
-- version_id = the PRD version that was in context when the message was sent.
-- ---------------------------------------------------------------------------
create table public.messages (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  prd_id             uuid not null,
  version_id         uuid not null,
  role               text not null check (role in ('user', 'assistant')),
  persona            text check (persona in ('cto', 'customer', 'engineer', 'custom')),
  content            text not null check (char_length(content) between 1 and 40000),
  model              text,
  prompt_tokens      integer check (prompt_tokens >= 0),
  completion_tokens  integer check (completion_tokens >= 0),
  created_at         timestamptz not null default now(),
  -- the PRD and the version must both belong to the same user as this message
  foreign key (prd_id, user_id) references public.prds (id, user_id) on delete cascade,
  foreign key (version_id, user_id) references public.prd_versions (id, user_id) on delete cascade
);
create index messages_user_id_idx on public.messages (user_id);
create index messages_prd_id_created_at_idx on public.messages (prd_id, created_at);
-- supports the per-user daily message cap
create index messages_user_id_created_at_idx on public.messages (user_id, created_at);

-- ---------------------------------------------------------------------------
-- user_settings: one row per user
-- ---------------------------------------------------------------------------
create table public.user_settings (
  user_id          uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  default_persona  text not null default 'cto'
                   check (default_persona in ('cto', 'customer', 'engineer', 'custom')),
  custom_rubric    text check (char_length(custom_rubric) <= 4000),
  updated_at       timestamptz not null default now()
);
-- user_id is the primary key, so it is already indexed.

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.prds          enable row level security;
alter table public.prd_versions  enable row level security;
alter table public.messages      enable row level security;
alter table public.user_settings enable row level security;

-- Defense in depth: signed-out (anon) role gets no table privileges at all.
revoke all on public.prds, public.prd_versions, public.messages, public.user_settings from anon;

-- prds: select / insert / update / delete
create policy "prds_select_own" on public.prds
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "prds_insert_own" on public.prds
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "prds_update_own" on public.prds
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "prds_delete_own" on public.prds
  for delete to authenticated using ((select auth.uid()) = user_id);

-- prd_versions: select / insert / delete (immutable, so no update)
create policy "prd_versions_select_own" on public.prd_versions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "prd_versions_insert_own" on public.prd_versions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "prd_versions_delete_own" on public.prd_versions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- messages: select / insert / delete (immutable, so no update)
create policy "messages_select_own" on public.messages
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "messages_insert_own" on public.messages
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "messages_delete_own" on public.messages
  for delete to authenticated using ((select auth.uid()) = user_id);

-- user_settings: select / insert / update / delete
create policy "user_settings_select_own" on public.user_settings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "user_settings_insert_own" on public.user_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "user_settings_update_own" on public.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "user_settings_delete_own" on public.user_settings
  for delete to authenticated using ((select auth.uid()) = user_id);
