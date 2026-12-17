-- Reminders while waiting on the customer (PRD results-vs-orders, slice 07).
--
-- 1. A last-day reminder: one email 24 hours before a Result's card hold or a
--    Payment link ends. It is sent once, so it is stamped, not counted: it
--    never uses up one of results_payment_reminder_max.
-- 2. Payment link reminders: an unpaid, unexpired Payment link is reminded on
--    the same settings as a Result's Payment reminder, so the link row gets
--    the same counter and stamps. A resend renews the link and zeroes them.
--
-- The daily results-sla job writes these columns and nothing else: no
-- charge, capture, release or status change comes from a reminder.
--
-- DEPLOY ORDER: apply before the code. Idempotent.

alter table public.mp_config_responses
  add column if not exists last_day_reminder_at timestamptz;

comment on column public.mp_config_responses.last_day_reminder_at is
  'When the last-day Payment reminder went out, 24 hours before the card hold ends. Sent once; not counted in payment_reminder_count.';

alter table public.order_payment_links
  add column if not exists payment_reminder_count integer not null default 0 check (payment_reminder_count >= 0),
  add column if not exists payment_reminder_last_at timestamptz,
  add column if not exists last_day_reminder_at timestamptz;

comment on column public.order_payment_links.payment_reminder_count is
  'Payment link reminders sent since the link was made or last renewed; capped by results_payment_reminder_max.';
comment on column public.order_payment_links.payment_reminder_last_at is
  'When the last counted Payment link reminder went out.';
comment on column public.order_payment_links.last_day_reminder_at is
  'When the last-day Payment link reminder went out, 24 hours before expires_at. Sent once per link lifetime; not counted.';
