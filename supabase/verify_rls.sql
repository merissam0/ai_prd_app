-- Run in the Supabase SQL Editor AFTER the migration. Read-only checks.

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
  and table_name in ('prds', 'prd_versions', 'messages', 'user_settings');

-- 4) Every table should have an index covering user_id.
select tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public' and indexdef ilike '%user_id%'
order by tablename;
