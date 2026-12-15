-- Minimal stand-in for the live schema the Sleepers migration touches
-- (ADR 0065), with rows from before it: Customers, paid and unpaid pillow lines
-- with Pillow for answers, and Staff links. The customer_pillows and Staff
-- Fitting record migrations themselves run on top of this (scripts/check-sleepers-sql.sh). Used against a
-- throwaway local Postgres only; never run against a real project.

create extension if not exists pgcrypto;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if;
end $$;

create schema if not exists auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);

grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create table mp_staff (id uuid primary key default gen_random_uuid(), name text not null);
create table bom_templates (id bigint primary key, name text not null);

create table customers (
  id    uuid primary key default gen_random_uuid(),
  email text not null
);

create table orders (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid references customers(id) on delete set null,
  status      text not null default 'confirmed',
  paid_at     timestamptz
);

create table order_items (
  id                     uuid primary key default gen_random_uuid(),
  order_id               uuid not null references orders(id) on delete cascade,
  quantity               integer not null check (quantity > 0),
  returned_quantity      integer not null default 0,
  kind                   text not null default 'goods',
  customization_snapshot jsonb
);

create table mp_config_responses (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid,
  data        jsonb not null default '{}'
);

create table admin_roles (key text primary key, permissions text[] not null default '{}');

-- 20261101100000_customer_fittings.sql, the columns this migration and
-- 20261215100000_staff_fitting_records.sql read.
create table customer_fittings (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references customers(id) on delete cascade,
  fitted_at        timestamptz not null default now(),
  batch_id         uuid not null default gen_random_uuid(),
  source           text not null default 'google_form' check (source in ('google_form')),
  source_key       text not null default md5(random()::text),
  created_customer boolean not null default false,
  matched_by       text not null default 'email' check (matched_by in ('email', 'phone')),
  head_to_back_in  numeric(5,2) null check (head_to_back_in between 0 and 99)
);
alter table customer_fittings enable row level security;
revoke all on customer_fittings from anon, authenticated;

insert into customers (id, email) values
  ('c0000000-0000-4000-8000-000000000001', 'jamie@example.test'),
  ('c0000000-0000-4000-8000-000000000002', 'ben@example.test'),
  ('c0000000-0000-4000-8000-000000000003', 'nobody@example.test');

insert into orders (id, customer_id, status, paid_at) values
  ('00000000-0000-4000-8000-0000000a0001', 'c0000000-0000-4000-8000-000000000001', 'confirmed', now()),
  ('00000000-0000-4000-8000-0000000a0002', 'c0000000-0000-4000-8000-000000000001', 'pending', null),
  ('00000000-0000-4000-8000-0000000a0003', 'c0000000-0000-4000-8000-000000000002', 'delivered', now()),
  ('00000000-0000-4000-8000-0000000a0004', null, 'confirmed', now());

insert into mp_config_responses (id, data) values
  ('00000000-0000-4000-8000-0000000b0001', '{"name": "Jamie", "pillowFor": "self"}'),
  ('00000000-0000-4000-8000-0000000b0002', '{"name": " Mum ", "pillowFor": "other"}'),
  ('00000000-0000-4000-8000-0000000b0003', '{"name": "mum", "pillowFor": "other"}'),
  ('00000000-0000-4000-8000-0000000b0004', '{"name": "Robin"}'),
  ('00000000-0000-4000-8000-0000000b0005', '{"name": "Kai", "pillowFor": "other"}'),
  ('00000000-0000-4000-8000-0000000b0006', '{"name": "Mum", "pillowFor": "other"}'),
  ('00000000-0000-4000-8000-0000000b0007', '{"name": "Guest kid", "pillowFor": "other"}'),
  ('00000000-0000-4000-8000-0000000b0008', '{"name": "Mum", "pillowFor": "self"}'),
  ('00000000-0000-4000-8000-0000000b0009', '{"name": "Gran", "pillowFor": "other"}'),
  ('00000000-0000-4000-8000-0000000b0010', '{"name": "Mum", "pillowFor": "other"}');

-- Jamie's paid order: for me; Mum (a line of two); mum again; no answer; a bolster for Kai.
-- Jamie's unpaid order: for Kai. Ben's paid order: for his own Mum, and for me
-- with the name Mum. A guest's paid order: for someone else.
insert into order_items (id, order_id, quantity, customization_snapshot) values
  ('00000000-0000-4000-8000-0000000d0001', '00000000-0000-4000-8000-0000000a0001', 1,
   '{"product_type": "pillow", "result_id": "00000000-0000-4000-8000-0000000b0001"}'),
  ('00000000-0000-4000-8000-0000000d0002', '00000000-0000-4000-8000-0000000a0001', 2,
   '{"product_type": "pillow", "result_id": "00000000-0000-4000-8000-0000000b0002"}'),
  ('00000000-0000-4000-8000-0000000d0003', '00000000-0000-4000-8000-0000000a0001', 1,
   '{"product_type": "pillow", "result_id": "00000000-0000-4000-8000-0000000b0003"}'),
  ('00000000-0000-4000-8000-0000000d0004', '00000000-0000-4000-8000-0000000a0001', 1,
   '{"product_type": "pillow", "result_id": "00000000-0000-4000-8000-0000000b0004"}'),
  ('00000000-0000-4000-8000-0000000d0005', '00000000-0000-4000-8000-0000000a0001', 1,
   '{"product_type": "bolster", "result_id": "00000000-0000-4000-8000-0000000b0005"}'),
  ('00000000-0000-4000-8000-0000000d0006', '00000000-0000-4000-8000-0000000a0002', 1,
   '{"product_type": "pillow", "result_id": "00000000-0000-4000-8000-0000000b0005"}'),
  ('00000000-0000-4000-8000-0000000d0007', '00000000-0000-4000-8000-0000000a0003', 1,
   '{"product_type": "pillow", "result_id": "00000000-0000-4000-8000-0000000b0006"}'),
  ('00000000-0000-4000-8000-0000000d0008', '00000000-0000-4000-8000-0000000a0004', 1,
   '{"product_type": "pillow", "result_id": "00000000-0000-4000-8000-0000000b0007"}'),
  ('00000000-0000-4000-8000-0000000d0009', '00000000-0000-4000-8000-0000000a0003', 1,
   '{"product_type": "pillow", "result_id": "00000000-0000-4000-8000-0000000b0008"}');

-- Jamie returned the pillow for Gran, and one of two for Mum.
insert into order_items (id, order_id, quantity, returned_quantity, customization_snapshot) values
  ('00000000-0000-4000-8000-0000000d0010', '00000000-0000-4000-8000-0000000a0001', 1, 1,
   '{"product_type": "pillow", "result_id": "00000000-0000-4000-8000-0000000b0009"}'),
  ('00000000-0000-4000-8000-0000000d0011', '00000000-0000-4000-8000-0000000a0001', 2, 1,
   '{"product_type": "pillow", "result_id": "00000000-0000-4000-8000-0000000b0010"}');

insert into customer_fittings (id, customer_id) values
  ('00000000-0000-4000-8000-0000000f0001', 'c0000000-0000-4000-8000-000000000001');
