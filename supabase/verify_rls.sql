-- Run in the Supabase SQL Editor AFTER the migrations. Read-only checks.
-- Expected table privileges (query 9): `anon` none (no rows); `authenticated`: ai_usage INSERT, SELECT; messages DELETE, INSERT, SELECT;
-- prd_versions DELETE, INSERT, SELECT; prds DELETE, INSERT, SELECT, UPDATE; user_settings DELETE, INSERT, SELECT, UPDATE.
-- Expected policy counts: ai_usage 2, messages 3, prd_versions 3, prds 4, user_settings 4.

-- 1) Every table should show rls_enabled = true.
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by 1;

-- 2) Every policy should be for role {authenticated} and reference auth.uid().
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, cmd;

-- 3) anon should have no privileges on these tables (expect zero rows).
select table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and grantee = 'anon'
  and table_name in ('prds', 'prd_versions', 'messages', 'user_settings', 'ai_usage');

-- 4) Every table should have an index covering user_id.
select tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public' and indexdef ilike '%user_id%'
order by tablename;

-- 5) Policy counts per table (see expected counts at the top).
select tablename, count(*) as policies
from pg_policies
where schemaname = 'public'
group by tablename
order by tablename;

-- 6) reserve_ai_reply: anon must NOT be able to run it, authenticated must (expect false, true).
select
  has_function_privilege('anon', 'public.reserve_ai_reply(text)', 'execute')          as anon_can_execute,
  has_function_privilege('authenticated', 'public.reserve_ai_reply(text)', 'execute') as authenticated_can_execute;

-- 7) ai_usage should have only user_id, model, id, created_at (token columns were dropped).
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'ai_usage' order by ordinal_position;

-- 8) After the "remove attachments" migration: expect zero rows (no attachments table, no storage policies, no trigger function, bucket deleted).
select 'table' as what, tablename as name from pg_tables where schemaname = 'public' and tablename = 'attachments'
union all
select 'storage policy', policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'attachments_objects_%'
union all
select 'function', proname from pg_proc where proname = 'enforce_attachment_limits'
union all
select 'bucket', id from storage.buckets where id = 'prd-attachments'; -- a row here means the bucket is still to be deleted by hand

-- 9) After the "explicit grants" migration: the signed-in role must have exactly the privileges the policies allow
-- (no TRUNCATE/REFERENCES/TRIGGER), and `anon` must have none. Compare with the expected list at the top of this
-- file; this query only lists, it does not assert. A table missing from the `authenticated` rows has no
-- privilege at all, which is a failure: every signed-in query on it fails with error 42501. Any `anon` row is
-- also a failure.
select grantee, table_name, string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('authenticated', 'anon')
  and table_name in ('prds', 'prd_versions', 'messages', 'user_settings', 'ai_usage')
group by grantee, table_name
order by grantee, table_name;

-- 10) After the "knowledge" migration (product documents): RLS must be on for all three tables (expect true, true, true),
-- each with owner-scoped policies, and `anon` must have no privilege on them (expect zero rows from the second query).
select relname, relrowsecurity from pg_class
where relnamespace = 'public'::regnamespace and relname in ('knowledge_docs', 'knowledge_chunks', 'knowledge_upload_usage')
order by relname;

select grantee, table_name, string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public' and table_name in ('knowledge_docs', 'knowledge_chunks', 'knowledge_upload_usage')
  and grantee in ('anon', 'authenticated')
group by grantee, table_name
order by grantee, table_name;
-- expected for authenticated: knowledge_docs and knowledge_chunks = DELETE, INSERT, SELECT; knowledge_upload_usage = INSERT, SELECT.

-- 11) The search function must run as the caller (security_definer = false) and be executable by authenticated only
-- (expect false, then anon false / authenticated true).
select prosecdef as security_definer from pg_proc where proname = 'match_knowledge_chunks';
select has_function_privilege('anon', 'public.match_knowledge_chunks(extensions.vector, integer)', 'execute')          as anon_can_execute,
       has_function_privilege('authenticated', 'public.match_knowledge_chunks(extensions.vector, integer)', 'execute') as authenticated_can_execute;

-- 12) After the "message_images" migration. It lists; it does not assert.
-- a) The bucket must be private (expect public = false, 4194304 bytes, three image types).
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'message-images';

-- b) RLS must be on for storage.objects (expect true).
select relrowsecurity from pg_class where oid = 'storage.objects'::regclass;

-- c) EVERY policy on storage.objects, not only ours: policies are permissive and OR together, so one broad leftover
-- policy (from the removed attachments feature, or made in the dashboard) would defeat ours. Expect our three
-- ("message images: owner can read / upload / delete", roles {authenticated}, each with bucket_id = 'message-images' and
-- the owner-folder test in qual / with_check) and nothing that covers this bucket without that test.
select policyname, cmd, roles, qual, with_check from pg_policies
where schemaname = 'storage' and tablename = 'objects'
order by policyname;

-- d) What the API roles may do on storage.objects (expect authenticated to include DELETE, INSERT, SELECT; no anon rows).
select grantee, string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'storage' and table_name = 'objects' and grantee in ('anon', 'authenticated')
group by grantee order by grantee;

-- e) The limit trigger function must not be executable by the API roles (expect false, false).
select has_function_privilege('anon', 'public.enforce_image_limit()', 'execute')          as anon_can_execute,
       has_function_privilege('authenticated', 'public.enforce_image_limit()', 'execute') as authenticated_can_execute;
