-- Reference photos are photos of a customer, so they leave the public `media`
-- bucket (finding SD-009, replaces the storage choice in ADR 0014). They are
-- kept in a private bucket and read through short-lived signed links made on
-- the server. No storage.objects policy is added: only the service role
-- reaches the bucket.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('config-private', 'config-private', false, 10485760, array['image/webp'])
on conflict (id) do nothing;

-- A private file has no permanent link. The column stays until the photos
-- uploaded before this are moved (scripts/move-reference-photos.ts): a row that
-- still has a value here is one whose file is still in `media`.
alter table public.config_upload alter column hosted_url drop not null;
