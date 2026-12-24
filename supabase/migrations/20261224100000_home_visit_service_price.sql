-- The Home visit fee (PRD-home-visits decision D9, ADR 0024, ADR 0064).
--
-- A fourth Service: Staff customise a pillow at the customer's home. The fee is
-- set in Costings → Service fees, quoted at booking and collected in person with
-- a Staff order, never online. Seeded at $0, which means there is no home visit fee.
--
-- The code runs without this migration: it reads a missing home_visit row as $0
-- and refuses to save a fee until the key is allowed (the save route recognises
-- the constraint by its name, so keep it). Safe to apply before or after the code.
--
-- Additive: no stored row changes. Idempotent, and a fee already set stays.

alter table public.service_prices
  drop constraint if exists service_prices_key_check,
  add constraint service_prices_key_check
    check (key in ('measurement_premium', 'measurement_basic', 'readjustment', 'home_visit'));

insert into public.service_prices (key, msrp, currency) values
  ('home_visit', 0.00, 'SGD')
on conflict (key) do nothing;
