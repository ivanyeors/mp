-- Conversion upload: which paid Orders have been sent to Google Ads
-- (PRD-google-ads slice 04).
--
-- Written once a day by the results-sla cron
-- (lib/analytics/ad-conversions/upload.ts), which reads Orders and Visits and
-- sends each paid online Order whose Visit, or another Visit of the same
-- person in the 90 days before payment, carried a Google click id to the Data
-- Manager API. One row per Order:
--   sent     Google accepted it; never sent again.
--   failed   the request failed; retried next run until attempts reaches 5.
--   skipped  never sendable (paid more than 90 days after the click, or not
--            in SGD); last_error says why.
--
-- Holds no email and no hash of one: the Order's email is hashed in memory
-- for the request and kept nowhere else. last_error is scrubbed of anything
-- that looks like an email or a SHA-256 hash before it is written.

create table if not exists ad_conversion_uploads (
  order_id uuid primary key references orders (id) on delete cascade,
  platform text not null default 'google' check (platform = 'google'),
  click_id_kind text not null check (click_id_kind in ('gclid', 'gbraid', 'wbraid')),
  status text not null check (status in ('sent', 'failed', 'skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

-- Server-only, same shape as ad_spend_daily and the analytics tables after
-- 20261002000000_analytics_tables_server_only.sql: RLS on, the one policy
-- scoped to service_role, and no grants to client roles.
alter table ad_conversion_uploads enable row level security;

create policy "Service role full access ad_conversion_uploads"
  on ad_conversion_uploads for all to service_role using (true) with check (true);

revoke all on public.ad_conversion_uploads from anon, authenticated;
