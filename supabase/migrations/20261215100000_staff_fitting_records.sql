-- Staff-recorded Fitting records, their photos, and the Mbolster on record
-- (ADR 0042 n; owner, 2026-12-15).
--
-- customer_fittings held only Google Form rows: every record had an import
-- batch, a row key and how the import matched it. Staff now add a Fitting
-- record on the Customer page, with the customisation questionnaire's
-- questions. Such a record has source 'staff', no batch, no row key and no
-- match, and names the login that recorded it.
--
-- Head to back may be below zero, as the questionnaire allows (the head sits
-- in front of the back line), so its check widens from 0..99 to -9..99.
--
-- customer_fitting_photos: the front and side photo Staff upload with a
-- Staff-recorded Fitting record, kept as a WebP data URL. Server-only.
--
-- customer_bolsters: the Mbolster a Customer has, one per Customer, as
-- customer_pillows is for the pillow: a length and a Filling Template.
-- Server-only.
--
-- customer-fittings is a new permission (lib/auth/permissions.ts) for adding
-- Fitting records and linking the pillow and Mbolster. Linking the pillow was
-- under customers-edit until now, so every role holding customers-edit is
-- given the new key and nobody loses what they could do.

alter table public.customer_fittings
  alter column batch_id drop not null,
  alter column source_key drop not null,
  alter column matched_by drop not null,
  alter column created_customer set default false,
  add column if not exists recorded_by_user_id uuid null references auth.users(id) on delete set null;

alter table public.customer_fittings drop constraint if exists customer_fittings_source_check;
alter table public.customer_fittings
  add constraint customer_fittings_source_check check (source in ('google_form', 'staff'));

alter table public.customer_fittings drop constraint if exists customer_fittings_source_shape;
alter table public.customer_fittings
  add constraint customer_fittings_source_shape check (
    (source = 'google_form' and batch_id is not null and source_key is not null and matched_by is not null)
    or (source = 'staff' and batch_id is null and source_key is null and matched_by is null)
  );

alter table public.customer_fittings drop constraint if exists customer_fittings_head_to_back_in_check;
alter table public.customer_fittings
  add constraint customer_fittings_head_to_back_in_check check (head_to_back_in between -9 and 99);

comment on column public.customer_fittings.recorded_by_user_id is
  'The login that added a Staff-recorded Fitting record (source = staff). Null for a Google Form row.';

create table if not exists public.customer_fitting_photos (
  id           uuid primary key default gen_random_uuid(),
  fitting_id   uuid not null references public.customer_fittings(id) on delete cascade,
  view         text not null check (view in ('front', 'side')),
  data_url     text not null check (data_url like 'data:image/webp;base64,%'),
  uploaded_at  timestamptz not null default now(),
  unique (fitting_id, view)
);

alter table public.customer_fitting_photos enable row level security;
revoke all on public.customer_fitting_photos from anon, authenticated;

comment on table public.customer_fitting_photos is
  'The front and side photo of a Staff-recorded Fitting record (ADR 0042 n). Server-only; previewed through a Staff-only route.';

create table if not exists public.customer_bolsters (
  customer_id           uuid primary key references public.customers(id) on delete cascade,
  bolster_length        text not null check (bolster_length in ('short', 'medium', 'long')),
  -- Null: the length is known and the filling is not. A deleted template leaves the length.
  filling_template_id   bigint null references public.bom_templates(id) on delete set null,
  linked_by_user_id     uuid null references auth.users(id) on delete set null,
  linked_by_profile_id  uuid null references public.mp_staff(id) on delete set null,
  linked_at             timestamptz not null default now()
);

create index if not exists customer_bolsters_template_idx
  on public.customer_bolsters (filling_template_id)
  where filling_template_id is not null;

alter table public.customer_bolsters enable row level security;
revoke all on public.customer_bolsters from anon, authenticated;

comment on table public.customer_bolsters is
  'The Mbolster a Customer has (ADR 0042 n): a length and a Filling Template, linked by Staff. Server-only, as customer_pillows.';

update admin_roles
set permissions = array_append(permissions, 'customer-fittings')
where 'customers-edit' = any (permissions)
  and not ('customer-fittings' = any (permissions));
