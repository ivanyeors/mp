-- Stand-in for public.landing_sections (0027_landing_sections.sql plus the
-- draft columns of 20260909000000_landing_section_drafts.sql), with Pick your
-- Mpillow in the middle and two draft moves pending: one after it, one before.
create table public.landing_sections (
  id             uuid primary key default gen_random_uuid(),
  section_type   text not null,
  slug           text not null unique,
  position       integer not null,
  visible        boolean not null default true,
  content        jsonb not null default '{}',
  draft_content  jsonb,
  draft_position integer,
  draft_visible  boolean,
  draft_deleted  boolean,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

insert into public.landing_sections (slug, section_type, position) values
  ('hero', 'hero', 0), ('size-matters', 'text_image', 1), ('marquee', 'marquee', 2),
  ('ambassadors', 'text_image', 3), ('stories', 'stories', 4),
  ('pick-your-mpillow', 'pick_your_mpillow', 5), ('neck-pains', 'neck_pains', 6),
  ('why-choose', 'why_choose_highlights', 7), ('mbolster', 'product_card', 8);
update public.landing_sections set draft_position = 7 where slug = 'mbolster';
update public.landing_sections set draft_position = 3 where slug = 'stories';

-- The cases where the migration must do nothing: no rows at all (the page
-- renders the code's seed layout), and no Pick your Mpillow.
create schema empty_case;
create table empty_case.landing_sections (like public.landing_sections including all);
create schema no_pick_case;
create table no_pick_case.landing_sections (like public.landing_sections including all);
insert into no_pick_case.landing_sections (slug, section_type, position) values ('hero', 'hero', 0), ('mbolster', 'product_card', 1);

-- An unpublished reorder that moved Pick your Mpillow itself: every row carries a
-- draft position (as the reorder route writes them), with Pick at 1.
create schema moved_pick_case;
create table moved_pick_case.landing_sections (like public.landing_sections including all);
insert into moved_pick_case.landing_sections (slug, section_type, position, draft_position) values
  ('hero', 'hero', 0, 0), ('stories', 'stories', 1, 2), ('pick-your-mpillow', 'pick_your_mpillow', 2, 1),
  ('mbolster', 'product_card', 3, 3);
