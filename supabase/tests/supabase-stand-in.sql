-- What Supabase gives a project before its first migration, as far as the
-- migrations in supabase/migrations reach: the API roles and the default
-- privileges they get on new tables, the auth, storage and cron schemas, and
-- `customers_data`, a table made in the dashboard
-- before migrations were kept. For checks that apply every migration to a
-- throwaway local Postgres (scripts/check-bounce-unsubscribes-sql.sh). Never
-- run against a real project.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create schema if not exists extensions;
create schema if not exists storage;
create schema if not exists cron;
grant usage on schema public, extensions to anon, authenticated, service_role;
-- Supabase's default privileges: a table, sequence or function a migration
-- (run as postgres) makes in public starts with every permission for the API
-- roles, so a migration that keeps a role out must revoke it itself.
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  phone text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  raw_app_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now(),
  last_sign_in_at timestamptz,
  email_confirmed_at timestamptz
);
create table if not exists auth.identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  provider text,
  provider_id text,
  identity_data jsonb,
  email text,
  created_at timestamptz default now(),
  last_sign_in_at timestamptz
);
create or replace function auth.uid() returns uuid language sql stable as
  $f$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;
create or replace function auth.role() returns text language sql stable as
  $f$ select nullif(current_setting('request.jwt.claim.role', true), '') $f$;
create or replace function auth.jwt() returns jsonb language sql stable as
  $f$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $f$;

create table if not exists storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint,
  allowed_mime_types text[], created_at timestamptz default now()
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text,
  owner uuid, metadata jsonb, created_at timestamptz default now()
);
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text) returns text[] language sql as
  $f$ select string_to_array(name, '/') $f$;

create or replace function cron.schedule(a text, b text, c text) returns bigint language sql as $f$ select 1::bigint $f$;
create or replace function cron.unschedule(a text) returns boolean language sql as $f$ select true $f$;

create table if not exists public.customers_data (id uuid primary key default gen_random_uuid(), user_id uuid);
drop policy if exists "Allow users to view their own data" on public.customers_data;
create policy "Allow users to view their own data" on public.customers_data for select using (true);
