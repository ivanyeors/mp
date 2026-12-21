-- A stand-in for the parts of the live schema the Star catch migration
-- (20261221100000_star_catch.sql) touches: Supabase's three API roles with
-- the default privileges a new table or function gets in public (so the
-- migration's revokes are what keeps them out), site_settings as
-- 20260308000000_create_site_settings.sql left it, and customers with the
-- columns 0028_ecommerce.sql gave it. scripts/check-star-catch-sql.sh loads it
-- into a throwaway Postgres; it is never run against a real database.

create extension if not exists pgcrypto;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;

create table if not exists site_settings (
  key        text primary key,
  value      text not null,
  updated_at timestamptz default now()
);
alter table site_settings enable row level security;
create policy "public_read" on site_settings for select using (true);

create table if not exists customers (
  id           uuid primary key default gen_random_uuid(),
  email        text not null,
  first_name   text,
  last_name    text,
  created_at   timestamptz not null default now()
);
-- auth_user_id as 0037_customer_auth.sql added it; admin_users (0038_admin_rbac.sql) and
-- partner_users (20260728000000_partner_users.sql) with the columns the leaderboard reads.
alter table customers add column if not exists auth_user_id uuid unique;
create table if not exists admin_users (
  id           uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  email        text not null,
  is_active    boolean not null default true
);
create table if not exists partner_users (
  id                 uuid primary key default gen_random_uuid(),
  auth_user_id       uuid unique,
  email              text not null,
  application_status text not null default 'pending' check (application_status in ('pending','approved','rejected')),
  backup_email          text,
  backup_email_verified boolean not null default false
);
