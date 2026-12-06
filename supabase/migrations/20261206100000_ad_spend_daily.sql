-- Ad spend per campaign per day (PRD-google-ads slice 02).
--
-- Written daily by the GA4 Data API ingest chained in the results-sla cron
-- (lib/analytics/ad-spend/ingest.ts); read by the Analytics page's server
-- actions through the service role. The DB is the source of truth (ADR 0007):
-- the page never calls Google live.
--
-- spend_date is the day as GA4 reports it, in the property's time zone
-- (Asia/Singapore for mpillow.com). cost is what the platform reported, in the
-- currency recorded beside it: never converted, never estimated. GA4 restates
-- cost for a few days, so the ingest re-reads the last 7 days and upserts on
-- the primary key.

create table if not exists ad_spend_daily (
  platform text not null,
  spend_date date not null,
  campaign_id text not null,
  campaign_name text not null default '',
  cost numeric(12,2) not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  clicks integer not null default 0,
  impressions integer not null default 0,
  fetched_at timestamptz not null default now(),
  primary key (platform, spend_date, campaign_id)
);

-- Server-only, same shape as the GA4 staging table analytics_ga_events after
-- 20261002000000_analytics_tables_server_only.sql: RLS on, the one policy
-- scoped to service_role, and no grants to client roles.
alter table ad_spend_daily enable row level security;

create policy "Service role full access ad_spend_daily"
  on ad_spend_daily for all to service_role using (true) with check (true);

revoke all on public.ad_spend_daily from anon, authenticated;
