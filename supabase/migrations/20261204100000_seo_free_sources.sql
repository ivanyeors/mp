-- Search data from free sources (PRD-own-search-data, phase 1).
--
-- Raw, dated snapshots from forever-free APIs, written by the results-sla cron.
-- Nothing here is a calculated metric: the calculation layer (phase 2) reads these
-- tables, and so do the scheduled agents through views it adds. Every table is
-- server-only: RLS on with no policies, no grants to client roles.

-- When each weekly source last ran, so a missed Monday is caught up the next day
-- instead of skipping a week. ok_at is the last run that succeeded.
create table if not exists seo_source_runs (
  source text primary key,         -- ahrefs_dr | bing | pagespeed
  ran_at timestamptz not null,
  ok_at timestamptz,
  note text
);

-- Ahrefs' free Domain Rating, weekly. Shown anywhere only with the credit
-- "Domain Rating by Ahrefs" linked to https://ahrefs.com/ (Domain Rating License).
create table if not exists seo_authority_snapshots (
  date date not null,
  provider text not null,          -- ahrefs
  target text not null,            -- the domain as asked
  metric text not null,            -- domain_rating
  version text not null default '',-- dr3 | dr4
  value double precision not null,
  primary key (date, provider, target, metric, version)
);

-- Competitor domains whose free DR is tracked beside ours. Staff add rows; a
-- bare lower-case host, at most a short list (the DR licence forbids bulk use).
create table if not exists seo_competitors (
  domain text primary key check (domain = lower(domain) and domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  label text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Links into our pages, from Bing Webmaster Tools (via = 'bing'). first_seen is
-- the first pull that had the link, last_seen the latest. A link whose
-- last_seen is older than the source's latest pull has gone.
create table if not exists seo_backlinks (
  via text not null,
  source_url text not null,
  target_url text not null,
  source_host text not null,
  anchor text not null default '',
  first_seen date not null,
  last_seen date not null,
  primary key (via, source_url, target_url)
);

create index if not exists idx_seo_backlinks_source_host on seo_backlinks (source_host);

-- Search volumes per keyword, as each source reports them (Bing: weekly
-- impressions on Bing for the keyword in that market).
create table if not exists seo_keyword_metrics (
  date date not null,
  keyword text not null,
  source text not null,            -- bing
  country text not null default '',
  language text not null default '',
  impressions bigint,
  broad_impressions bigint,
  synced_at timestamptz not null default now(),
  primary key (date, keyword, source, country, language)
);

-- Bing's crawl issues for our pages, one snapshot per weekly pull.
create table if not exists seo_bing_crawl_issues (
  seen_on date not null,
  url text not null,
  http_code integer,
  issues text[] not null default '{}',   -- Code301 | Code4xx | BlockedByRobotsTxt | ...
  in_links integer,
  primary key (seen_on, url)
);

-- Our own crawl of our pages, one row per URL with its latest result, the same
-- lifecycle as seo_url_inspections: attempted_at decides whose turn is next,
-- audited_at is the last fetch that got an answer. issues is
-- [{ "code", "detail", "since" }]; since is kept while that issue persists.
create table if not exists seo_site_audits (
  url text primary key,
  in_sitemap boolean not null default false,
  status_code integer,
  location text,
  title text,
  issues jsonb not null default '[]'::jsonb,
  audited_at timestamptz,
  attempted_at timestamptz not null default now(),
  error text
);

-- PageSpeed Insights for key pages, weekly. lab_* is Lighthouse on Google's
-- machine; field_* is Chrome users' 75th percentile (CrUX), null when Google
-- has too little traffic for the page. field_cls is the CrUX value ÷ 100.
create table if not exists seo_page_speed (
  date date not null,
  url text not null,
  strategy text not null,          -- mobile | desktop
  lab_score double precision,      -- 0–1
  lab_lcp_ms double precision,
  lab_cls double precision,
  lab_tbt_ms double precision,
  field_lcp_ms double precision,
  field_inp_ms double precision,
  field_cls double precision,
  field_category text,             -- FAST | AVERAGE | SLOW
  lighthouse_version text,
  primary key (date, url, strategy)
);

alter table seo_source_runs enable row level security;
alter table seo_authority_snapshots enable row level security;
alter table seo_competitors enable row level security;
alter table seo_backlinks enable row level security;
alter table seo_keyword_metrics enable row level security;
alter table seo_bing_crawl_issues enable row level security;
alter table seo_site_audits enable row level security;
alter table seo_page_speed enable row level security;
revoke all on public.seo_source_runs from anon, authenticated;
revoke all on public.seo_authority_snapshots from anon, authenticated;
revoke all on public.seo_competitors from anon, authenticated;
revoke all on public.seo_backlinks from anon, authenticated;
revoke all on public.seo_keyword_metrics from anon, authenticated;
revoke all on public.seo_bing_crawl_issues from anon, authenticated;
revoke all on public.seo_site_audits from anon, authenticated;
revoke all on public.seo_page_speed from anon, authenticated;
