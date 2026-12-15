-- ai_usage: one row per AI reply, used to enforce the per-user daily reply cap.
--
-- Why a separate table: the cap used to count assistant rows in `messages`, but those cascade-delete
-- with their PRD, so a user at the cap could delete the PRD and reset it. This table has NO foreign key
-- to prds/messages and NO update or delete policy, so a user cannot erase their own usage.
-- (Rows are removed only if the whole auth user is deleted.)
create table public.ai_usage (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  model              text,
  prompt_tokens      integer check (prompt_tokens >= 0),
  completion_tokens  integer check (completion_tokens >= 0),
  created_at         timestamptz not null default now()
);
-- covers both the user_id index requirement and the "replies since midnight" query
create index ai_usage_user_id_created_at_idx on public.ai_usage (user_id, created_at);

alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon;

create policy "ai_usage_select_own" on public.ai_usage
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "ai_usage_insert_own" on public.ai_usage
  for insert to authenticated with check ((select auth.uid()) = user_id);
-- intentionally no update or delete policy
