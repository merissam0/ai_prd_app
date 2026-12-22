-- One image per follow-up message, kept in a private bucket. Run this BEFORE the code that uses it.
-- Object path: <user id>/<prd id>/<message id>.<png|jpg|webp>. The first folder is always the owner.

alter table public.messages
  add column image_path text,
  add column image_mime text;

alter table public.messages
  add constraint messages_image_pair_check check ((image_path is null) = (image_mime is null)),
  add constraint messages_image_mime_check check (image_mime is null or image_mime in ('image/png', 'image/jpeg', 'image/webp')),
  add constraint messages_image_role_check check (image_path is null or role = 'user'),
  add constraint messages_image_owner_check check (image_path is null or split_part(image_path, '/', 1) = user_id::text),
  add constraint messages_image_length_check check (image_path is null or char_length(image_path) <= 200),
  -- The exact shape the app writes: no `..`, no empty segments, and the extension must match the stored type.
  add constraint messages_image_shape_check check (
    image_path is null or image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpg|webp)$'
  ),
  add constraint messages_image_extension_check check (
    image_path is null
    or (image_mime = 'image/png' and image_path ~ '\.png$')
    or (image_mime = 'image/jpeg' and image_path ~ '\.jpg$')
    or (image_mime = 'image/webp' and image_path ~ '\.webp$')
  );

-- Private bucket: 4 MB per object, three image types. Not public: images are served by the app after an ownership check.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-images', 'message-images', false, 4 * 1024 * 1024, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Owner-only access, by the first folder of the path. No update policy (an image is never edited), nothing for anon.
create policy "message images: owner can read"
  on storage.objects for select to authenticated
  using (bucket_id = 'message-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "message images: owner can upload"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'message-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "message images: owner can delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'message-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- At most 100 messages with an image per user, counted under a per-user lock so parallel inserts cannot exceed it.
create or replace function public.enforce_image_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  max_images constant integer := 100;
begin
  if new.image_path is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('message_images_limit:' || new.user_id::text, 0));
  if (select count(*) from public.messages where user_id = new.user_id and image_path is not null) >= max_images then
    raise exception 'Image limit reached' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.enforce_image_limit() from public, anon, authenticated;
create trigger messages_enforce_image_limit
  before insert on public.messages
  for each row execute function public.enforce_image_limit();

notify pgrst, 'reload schema';
