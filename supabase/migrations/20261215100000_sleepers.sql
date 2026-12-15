-- Sleepers: whose pillow or bolster each one is (ADR 0064,
-- .claude/PRD-sleepers/issues/02-schema-and-read-model.md).
--
-- A Sleeper is a person a Customer's pillows and bolsters are for, known only
-- by a name or nickname. No Sleeper means the buyer, so every row that exists
-- before this migration keeps its meaning: the buyer's.
--
--  - customer_sleepers: the names, 1 to 80 characters, unique within the
--    Customer without regard to case or surrounding spaces. Deleted with the
--    Customer.
--  - order_item_sleepers: who each unit of an order line is for. No row is not
--    answered, read as the buyer's. A row with no Sleeper is "for me". A row
--    with removed_at set is one the Customer removed: their own account reads
--    the unit as unanswered, Staff still see it as that Sleeper's. A Sleeper
--    with a unit tied to it cannot be deleted (rename it instead); deleting the
--    Customer clears the answers first, so the names still go with them.
--  - customer_pillows: one Staff link per Customer and Sleeper, where it was one
--    per Customer. Existing rows have no Sleeper: the buyer's.
--  - customer_fittings.sleeper_id: a Fitting record Staff assigned to a Sleeper.
--
-- A Sleeper is only ever tied to its own Customer's things: customer_pillows and
-- customer_fittings by a foreign key on (sleeper_id, customer_id), and an order
-- line by a trigger, since the Customer is on the order, not the line. A Sleeper
-- never moves to another Customer, and an order with answered lines never
-- changes Customer.
--
-- Staff-only, as customer_pillows: RLS on with no policy, and no grant to the
-- client roles. The service role bypasses RLS.
--
-- Backfill: a paid pillow line still held, from a Result whose Pillow for answer is
-- 'other' with a name gets that Customer's Sleeper of that name (created once)
-- on each unit; 'self' gets units with no Sleeper; no answer gets nothing. Only
-- lines with no answer yet are filled, so a second run writes nothing and never
-- undoes a later rename or change.
--
-- Idempotent.

create table if not exists public.customer_sleepers (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references public.customers(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  created_by   text not null check (created_by in ('customer', 'staff')),
  created_at   timestamptz not null default now(),
  constraint customer_sleepers_id_customer_key unique (id, customer_id)
);

create unique index if not exists customer_sleepers_name_idx
  on public.customer_sleepers (customer_id, lower(btrim(name)));

alter table public.customer_sleepers enable row level security;
revoke all on public.customer_sleepers from anon, authenticated;

create table if not exists public.order_item_sleepers (
  order_item_id  uuid not null references public.order_items(id) on delete cascade,
  unit           integer not null check (unit >= 1),
  sleeper_id     uuid null references public.customer_sleepers(id) on delete restrict,
  answered_by    text not null check (answered_by in ('customer', 'staff', 'result')),
  answered_at    timestamptz not null default now(),
  removed_at     timestamptz null,
  primary key (order_item_id, unit)
);

create index if not exists order_item_sleepers_sleeper_idx
  on public.order_item_sleepers (sleeper_id)
  where sleeper_id is not null;

alter table public.order_item_sleepers enable row level security;
revoke all on public.order_item_sleepers from anon, authenticated;

create or replace function public.order_item_sleepers_check()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_customer uuid;
  v_quantity integer;
begin
  select o.customer_id, i.quantity
    into v_customer, v_quantity
    from public.order_items i
    join public.orders o on o.id = i.order_id
   where i.id = new.order_item_id;
  if new.unit > coalesce(v_quantity, 0) then
    raise exception 'order line % has no unit %', new.order_item_id, new.unit
      using errcode = 'check_violation';
  end if;
  if new.sleeper_id is not null and not exists (
    select 1 from public.customer_sleepers s
     where s.id = new.sleeper_id and s.customer_id = v_customer
  ) then
    raise exception 'Sleeper % is not the Customer of order line %', new.sleeper_id, new.order_item_id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_order_item_sleepers_check on public.order_item_sleepers;
create trigger trg_order_item_sleepers_check
before insert or update on public.order_item_sleepers
for each row execute procedure public.order_item_sleepers_check();

create or replace function public.customer_sleepers_keep_customer()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.customer_id is distinct from old.customer_id then
    raise exception 'a Sleeper stays with its Customer' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_customer_sleepers_keep_customer on public.customer_sleepers;
create trigger trg_customer_sleepers_keep_customer
before update of customer_id on public.customer_sleepers
for each row execute procedure public.customer_sleepers_keep_customer();

create or replace function public.orders_keep_sleeper_customer()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.customer_id is distinct from old.customer_id and exists (
    select 1
      from public.order_items i
      join public.order_item_sleepers a on a.order_item_id = i.id
     where i.order_id = new.id and a.sleeper_id is not null
  ) then
    raise exception 'order % has lines tied to its Customer''s Sleepers', new.id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_keep_sleeper_customer on public.orders;
create trigger trg_orders_keep_sleeper_customer
before update of customer_id on public.orders
for each row execute procedure public.orders_keep_sleeper_customer();

create or replace function public.customers_clear_sleeper_answers()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  delete from public.order_item_sleepers a
   using public.customer_sleepers s
   where s.id = a.sleeper_id and s.customer_id = old.id;
  return old;
end;
$$;

drop trigger if exists trg_customers_clear_sleeper_answers on public.customers;
create trigger trg_customers_clear_sleeper_answers
before delete on public.customers
for each row execute procedure public.customers_clear_sleeper_answers();

revoke execute on function public.order_item_sleepers_check() from public, anon, authenticated;
revoke execute on function public.customer_sleepers_keep_customer() from public, anon, authenticated;
revoke execute on function public.orders_keep_sleeper_customer() from public, anon, authenticated;
revoke execute on function public.customers_clear_sleeper_answers() from public, anon, authenticated;

-- customer_pillows: one per Customer and Sleeper.
alter table public.customer_pillows add column if not exists sleeper_id uuid null;
alter table public.customer_pillows add column if not exists id uuid not null default gen_random_uuid();
alter table public.customer_pillows alter column customer_id set not null;

do $$
begin
  if exists (
    select 1
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
     where c.conrelid = 'public.customer_pillows'::regclass
       and c.contype = 'p'
       and a.attname = 'customer_id'
  ) then
    alter table public.customer_pillows drop constraint customer_pillows_pkey;
    alter table public.customer_pillows add constraint customer_pillows_pkey primary key (id);
  end if;
  if not exists (
    select 1 from pg_constraint
     where conname = 'customer_pillows_person_key' and conrelid = 'public.customer_pillows'::regclass
  ) then
    alter table public.customer_pillows
      add constraint customer_pillows_person_key unique nulls not distinct (customer_id, sleeper_id);
  end if;
  if not exists (
    select 1 from pg_constraint
     where conname = 'customer_pillows_sleeper_fkey' and conrelid = 'public.customer_pillows'::regclass
  ) then
    alter table public.customer_pillows
      add constraint customer_pillows_sleeper_fkey foreign key (sleeper_id, customer_id)
      references public.customer_sleepers (id, customer_id) on delete cascade;
  end if;
end $$;

comment on column public.customer_pillows.sleeper_id is
  'The Sleeper this Staff link is for (ADR 0064). Null: the buyer, as every link before Sleepers.';

-- customer_fittings: a Fitting record Staff assigned to a Sleeper.
alter table public.customer_fittings add column if not exists sleeper_id uuid null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'customer_fittings_sleeper_fkey' and conrelid = 'public.customer_fittings'::regclass
  ) then
    alter table public.customer_fittings
      add constraint customer_fittings_sleeper_fkey foreign key (sleeper_id, customer_id)
      references public.customer_sleepers (id, customer_id) on delete set null (sleeper_id);
  end if;
end $$;

create index if not exists customer_fittings_sleeper_idx
  on public.customer_fittings (sleeper_id)
  where sleeper_id is not null;

-- Backfill from the Results' Pillow for answers. Both statements read the same
-- unanswered lines: the Sleepers first, then a row per unit still held (units
-- past quantity less returned are the ones a return took). A fully returned
-- line gets nothing, so no Sleeper is made that owns nothing.
insert into public.customer_sleepers (customer_id, name, created_by)
select distinct on (o.customer_id, lower(left(btrim(r.data ->> 'name'), 80)))
       o.customer_id, btrim(left(btrim(r.data ->> 'name'), 80)), 'customer'
  from public.order_items i
  join public.orders o on o.id = i.order_id
  join public.mp_config_responses r on r.id::text = i.customization_snapshot ->> 'result_id'
 where i.kind = 'goods'
   and jsonb_typeof(i.customization_snapshot -> 'result_id') = 'string'
   and i.customization_snapshot ->> 'product_type' = 'pillow'
   and o.customer_id is not null
   and o.paid_at is not null
   and o.status not in ('pending', 'cancelled', 'refunded', 'payment_failed')
   and i.quantity - i.returned_quantity > 0
   and r.data ->> 'pillowFor' = 'other'
   and btrim(coalesce(r.data ->> 'name', '')) <> ''
   and not exists (select 1 from public.order_item_sleepers a where a.order_item_id = i.id)
on conflict (customer_id, lower(btrim(name))) do nothing;

insert into public.order_item_sleepers (order_item_id, unit, sleeper_id, answered_by)
select i.id, u.unit, s.id, 'result'
  from public.order_items i
  join public.orders o on o.id = i.order_id
  join public.mp_config_responses r on r.id::text = i.customization_snapshot ->> 'result_id'
  cross join lateral generate_series(1, i.quantity - i.returned_quantity) as u(unit)
  left join public.customer_sleepers s
    on r.data ->> 'pillowFor' = 'other'
   and s.customer_id = o.customer_id
   and lower(btrim(s.name)) = lower(btrim(left(btrim(r.data ->> 'name'), 80)))
 where i.kind = 'goods'
   and jsonb_typeof(i.customization_snapshot -> 'result_id') = 'string'
   and i.customization_snapshot ->> 'product_type' = 'pillow'
   and o.customer_id is not null
   and o.paid_at is not null
   and o.status not in ('pending', 'cancelled', 'refunded', 'payment_failed')
   and (
     r.data ->> 'pillowFor' = 'self'
     or (r.data ->> 'pillowFor' = 'other' and s.id is not null)
   )
   and not exists (select 1 from public.order_item_sleepers a where a.order_item_id = i.id)
on conflict (order_item_id, unit) do nothing;
