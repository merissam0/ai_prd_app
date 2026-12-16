-- Run in the Supabase SQL Editor AFTER the migrations. Read-only checks.
-- Expected policy counts: ai_usage 2, attachments 3, messages 3, prd_versions 3, prds 4, user_settings 4.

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
  and table_name in ('prds', 'prd_versions', 'messages', 'user_settings', 'ai_usage', 'attachments');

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

-- 8) Storage bucket: expect one row, public = false, file_size_limit = 10485760, three image types.
select id, public, file_size_limit, allowed_mime_types
from storage.buckets where id = 'prd-attachments';

-- 9) Storage policies for the bucket: expect exactly three (select, insert, delete), all for {authenticated}.
select policyname, cmd, roles
from pg_policies
where schemaname = 'storage' and tablename = 'objects' and policyname like 'attachments_objects_%'
order by cmd;

-- 10) After the PDF migration: the bucket should allow 4 types, including application/pdf.
select allowed_mime_types from storage.buckets where id = 'prd-attachments';

-- 11) After the PDF migration: the CHECK constraints on attachments (expect kind_mime, storage_path, path_kind, size_bytes, original_name).
select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.attachments'::regclass and contype = 'c'
order by conname;
