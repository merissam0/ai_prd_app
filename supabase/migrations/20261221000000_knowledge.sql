-- Product documents for the reviewer (RAG): a private library per user, chunked and embedded, searched by similarity.
--
-- * knowledge_docs / knowledge_chunks: owner-scoped (RLS), composite foreign key so a chunk can only belong to a
--   document the same user owns. The text and vectors are the user's product knowledge: nothing here is shared.
-- * Limits that hold even when the app is bypassed (a user can call /rest/v1 with their own token): documents per
--   user, chunks per user, size checks, and a daily upload cap on an insert-only usage table (so adding and deleting in
--   a loop cannot spend embeddings without bound). Keep src/lib/limits.ts equal (tests/unit/knowledge-sql-limits.test.ts).
-- * match_knowledge_chunks: `security invoker`, so RLS decides what a caller can see; the user_id filter is a second lock.
-- * messages.sources: titles of the documents consulted for a reply (text, so deleting a document does not break old replies).
--
-- Run in the Supabase SQL Editor (dev project first). Safe to read top to bottom; run once.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------- tables
create table public.knowledge_docs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null,
  char_count  integer not null,
  created_at  timestamptz not null default now(),
  unique (id, user_id),
  constraint knowledge_docs_title_len check (char_length(title) between 1 and 120),
  constraint knowledge_docs_size check (char_count between 50 and 60000)
);
create index knowledge_docs_user_id_idx on public.knowledge_docs (user_id);

create table public.knowledge_chunks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  doc_id      uuid not null,
  position    integer not null check (position >= 0),
  content     text not null,
  embedding   extensions.vector(1536) not null,
  created_at  timestamptz not null default now(),
  foreign key (doc_id, user_id) references public.knowledge_docs (id, user_id) on delete cascade,
  constraint knowledge_chunks_len check (char_length(content) between 1 and 2000)
);
create index knowledge_chunks_user_id_idx on public.knowledge_chunks (user_id);
create index knowledge_chunks_doc_id_idx on public.knowledge_chunks (doc_id);
-- No vector index on purpose: a user's library is small (capped below) and the scan is exact.

-- Insert-only, like ai_usage: no update or delete policy, so a user cannot erase their own upload count.
create table public.knowledge_upload_usage (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index knowledge_upload_usage_user_id_created_at_idx on public.knowledge_upload_usage (user_id, created_at);

alter table public.messages add column sources text[];
alter table public.messages add constraint messages_sources_len check (sources is null or cardinality(sources) <= 6);

-- ---------------------------------------------------------------- row level security
alter table public.knowledge_docs         enable row level security;
alter table public.knowledge_chunks       enable row level security;
alter table public.knowledge_upload_usage enable row level security;

revoke all on public.knowledge_docs, public.knowledge_chunks, public.knowledge_upload_usage from anon;

create policy "knowledge_docs_select_own" on public.knowledge_docs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "knowledge_docs_insert_own" on public.knowledge_docs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "knowledge_docs_delete_own" on public.knowledge_docs
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "knowledge_chunks_select_own" on public.knowledge_chunks
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "knowledge_chunks_insert_own" on public.knowledge_chunks
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "knowledge_chunks_delete_own" on public.knowledge_chunks
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "knowledge_upload_usage_select_own" on public.knowledge_upload_usage
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "knowledge_upload_usage_insert_own" on public.knowledge_upload_usage
  for insert to authenticated with check ((select auth.uid()) = user_id);

-- A new project grants no table privileges to the signed-in role: grant exactly what the policies allow (no update, no truncate).
revoke all on public.knowledge_docs, public.knowledge_chunks, public.knowledge_upload_usage from authenticated;
grant select, insert, delete on public.knowledge_docs         to authenticated;
grant select, insert, delete on public.knowledge_chunks       to authenticated;
grant select, insert         on public.knowledge_upload_usage to authenticated;

-- ---------------------------------------------------------------- limits that hold when the app is bypassed
create or replace function public.enforce_doc_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  max_docs constant integer := 20;
begin
  perform pg_advisory_xact_lock(hashtextextended('knowledge_docs_limit:' || new.user_id::text, 0));
  if (select count(*) from public.knowledge_docs where user_id = new.user_id) >= max_docs then
    raise exception 'Document limit reached' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.enforce_doc_limit() from public, anon, authenticated;
create trigger knowledge_docs_enforce_limit
  before insert on public.knowledge_docs
  for each row execute function public.enforce_doc_limit();

create or replace function public.enforce_chunk_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  max_chunks constant integer := 400;
begin
  perform pg_advisory_xact_lock(hashtextextended('knowledge_chunks_limit:' || new.user_id::text, 0));
  if (select count(*) from public.knowledge_chunks where user_id = new.user_id) >= max_chunks then
    raise exception 'Chunk limit reached' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.enforce_chunk_limit() from public, anon, authenticated;
create trigger knowledge_chunks_enforce_limit
  before insert on public.knowledge_chunks
  for each row execute function public.enforce_chunk_limit();

-- Atomic daily upload reservation, same pattern as reserve_ai_reply. The cap lives here, not in a parameter.
create or replace function public.reserve_doc_upload()
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  daily_cap constant integer := 20;
  uid       uuid := (select auth.uid());
  day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  used      integer;
begin
  if uid is null then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('doc_upload:' || uid::text, 0));
  select count(*) into used from public.knowledge_upload_usage where user_id = uid and created_at >= day_start;
  if used >= daily_cap then
    return false;
  end if;
  insert into public.knowledge_upload_usage (user_id) values (uid);
  return true;
end;
$$;
revoke all on function public.reserve_doc_upload() from public, anon;
grant execute on function public.reserve_doc_upload() to authenticated;

-- ---------------------------------------------------------------- search
-- Cosine distance is `<=>`. The function has an empty search_path, so the operator is written schema-qualified.
-- Runs as the caller: RLS already limits both tables to the caller's rows; the user_id filter is a second lock.
create or replace function public.match_knowledge_chunks(query_embedding extensions.vector(1536), match_count integer)
returns table (chunk_id uuid, doc_title text, content text, similarity double precision)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id,
         d.title,
         c.content,
         1 - (c.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.knowledge_chunks c
  join public.knowledge_docs d on d.id = c.doc_id and d.user_id = c.user_id
  where c.user_id = (select auth.uid())
  order by c.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 20);
$$;
revoke all on function public.match_knowledge_chunks(extensions.vector, integer) from public, anon;
grant execute on function public.match_knowledge_chunks(extensions.vector, integer) to authenticated;
