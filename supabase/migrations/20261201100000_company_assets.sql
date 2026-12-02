-- Company assets: the links on Admin Panel → Company → Assets.
--
-- One row per link Staff pasted for quick access (a Google Drive file or
-- folder, a Doc, Sheet or Slides, a YouTube video, or any other web address).
-- Only the link is kept: nothing is copied out of Drive, and the page shows a
-- file through its host's own viewer. Not a Media Asset (media_assets), which
-- is a file the storefront serves.
--
-- mime_type is what Google Drive said the file is when the link was pasted,
-- and is null for a link outside Drive or when Drive could not be asked. It
-- only picks the icon and the kind shown on the card.
--
-- added_by is the email of the Staff member who pasted the link.

create table if not exists company_assets (
  id uuid primary key default gen_random_uuid(),
  url text not null check (url ~* '^https?://' and length(url) <= 2000),
  title text not null check (length(btrim(title)) between 1 and 200),
  mime_type text,
  added_by text,
  created_at timestamptz not null default now()
);

-- Server-only table: RLS on with no policies, and no grants to client roles.
-- The Admin Panel reads and writes it through the service role after checking
-- the `company-assets` permission.
alter table company_assets enable row level security;
revoke all on public.company_assets from anon, authenticated;
