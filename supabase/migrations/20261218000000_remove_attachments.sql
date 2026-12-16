-- Removes image and PDF attachments: the reviewer reads PRD text only.
-- Run in the Supabase SQL Editor. Safe to run twice.
--
-- The storage bucket itself is NOT deleted here: Supabase refuses direct deletes on storage tables
-- ("use the Storage API"). Dropping its policies below already leaves it unusable (no policy lets anyone
-- read, write or delete in it); empty it (select all files, delete) and then delete the bucket in Dashboard > Storage afterwards. Any files still in it are no longer
-- referenced by any row and are never served by the app.

drop policy if exists "attachments_objects_select_own" on storage.objects;
drop policy if exists "attachments_objects_insert_own" on storage.objects;
drop policy if exists "attachments_objects_delete_own" on storage.objects;

-- Dropping the table also drops its trigger, policies, indexes and constraints.
drop table if exists public.attachments;
drop function if exists public.enforce_attachment_limits();
