-- Search data views for the scheduled agents (PRD-own-search-data, slice 09, free sources).
--
-- The agents in company/agents/*.md read Supabase with SELECT only, through the
-- project's Supabase connector, on their own monthly runs. These views hand them
-- computed numbers from the phase-1 tables, so they never call Ahrefs, Bing,
-- Google or PageSpeed themselves. Aggregates and our own pages only: no view
-- reads a customer table. Each runs as the invoker and is server-only, like the
-- tables under it. The AI answer views (seo_agent_ai_*) and seo_agent_serp_share
-- come with their parked, paid slices (02, 08), not here.
--
-- Definitions shared with the Analytics page, which computes the same numbers:
-- - Referring domain: seo_backlinks.source_host lower-cased with a leading www.
--   removed, counted once across via (bing | gsc_csv | referral). Our own domains
--   (mpillow.com and its subdomains, *.myshopify.com) never count, filtered here
--   too. Every other host the exclusion list in lib/seo-metrics/referring-domains.ts
--   excludes is never written, and rows already stored from such a host are
--   deleted daily by the referral step (lib/seo-metrics/ingest-referrals.ts), so
--   the stored rows always match that list.
-- - Lost: only Bing links can be lost. A Bing link is lost when its last_seen is
--   13 days or more before Bing's latest pull: the later of max(last_seen) of
--   via = 'bing' and the UTC date of the last successful Bing run
--   (seo_source_runs.ok_at), so a pull that returned no links still ages the rest.
-- - A domain is new in the month of the earliest first_seen over all its links.
-- - Striking distance: Search Console web queries over the last 28 days of stored
--   data, impression-weighted position 8 to 20 inclusive, 10 impressions or more.
-- - Domain Rating: Ahrefs dr3. Shown anywhere only with "Domain Rating by Ahrefs"
--   linked to https://ahrefs.com/ (Domain Rating License).
--
-- Months are calendar months of the stored date. data_through is the latest day
-- stored in a month: before the month's last day, the month is not complete.

-- ---------------------------------------------------------------------
-- 1. Google web search totals for the site, per month (Search Console)
-- ---------------------------------------------------------------------
create or replace view public.seo_agent_search_monthly with (security_invoker = true) as
select
  date_trunc('month', m.date)::date                                         as month,
  sum(m.clicks)                                                             as clicks,
  sum(m.impressions)                                                        as impressions,
  round((sum(m.position_sum) / nullif(sum(m.impressions), 0))::numeric, 1)  as position,
  max(m.date)                                                               as data_through
from seo_daily_metrics m
where m.source = 'gsc_web' and m.dimension = 'total'
group by date_trunc('month', m.date);

revoke all on public.seo_agent_search_monthly from anon, authenticated;
grant select on public.seo_agent_search_monthly to service_role;

-- ---------------------------------------------------------------------
-- 2. Each tracked search per month, on Google (gsc_web) and Bing (bing_web)
-- ---------------------------------------------------------------------
-- Every tracked search has a row for every month its source has data, so one
-- not shown that month reads 0 impressions and a null position.
create or replace view public.seo_agent_tracked_queries_monthly with (security_invoker = true) as
with months as (
  select m.source, date_trunc('month', m.date)::date as month, max(m.date) as data_through
  from seo_daily_metrics m
  where m.source in ('gsc_web', 'bing_web') and m.dimension = 'query'
  group by m.source, date_trunc('month', m.date)
),
totals as (
  select
    m.source,
    date_trunc('month', m.date)::date as month,
    lower(m.key)                      as query,
    sum(m.clicks)                     as clicks,
    sum(m.impressions)                as impressions,
    sum(m.position_sum)               as position_sum
  from seo_daily_metrics m
  where m.source in ('gsc_web', 'bing_web') and m.dimension = 'query'
    and lower(m.key) in (select q.query from seo_target_queries q)
  group by m.source, date_trunc('month', m.date), lower(m.key)
)
select
  mo.month,
  mo.source,
  q.query,
  coalesce(t.clicks, 0)                                            as clicks,
  coalesce(t.impressions, 0)                                       as impressions,
  round((t.position_sum / nullif(t.impressions, 0))::numeric, 1)   as position,
  mo.data_through
from months mo
cross join seo_target_queries q
left join totals t on t.source = mo.source and t.month = mo.month and t.query = q.query;

revoke all on public.seo_agent_tracked_queries_monthly from anon, authenticated;
grant select on public.seo_agent_tracked_queries_monthly to service_role;

-- ---------------------------------------------------------------------
-- 3. Striking distance: Google queries just off page one
-- ---------------------------------------------------------------------
-- The 28 days are to_date and the 27 days before it, to_date being the latest
-- day of Search Console query data stored.
create or replace view public.seo_agent_striking_distance with (security_invoker = true) as
with latest as (
  select max(m.date) as to_date
  from seo_daily_metrics m
  where m.source = 'gsc_web' and m.dimension = 'query'
),
window_totals as (
  select
    m.key                                                as query,
    sum(m.clicks)                                        as clicks,
    sum(m.impressions)                                   as impressions,
    sum(m.position_sum) / nullif(sum(m.impressions), 0)  as position
  from seo_daily_metrics m, latest l
  where m.source = 'gsc_web' and m.dimension = 'query'
    and m.date > l.to_date - 28 and m.date <= l.to_date
  group by m.key
)
select
  w.query,
  w.clicks,
  w.impressions,
  round(w.position::numeric, 1)                                             as position,
  exists (select 1 from seo_target_queries q where q.query = w.query)       as is_tracked,
  l.to_date - 27                                                            as from_date,
  l.to_date
from window_totals w, latest l
where w.impressions >= 10
  and w.position between 8 and 20;

revoke all on public.seo_agent_striking_distance from anon, authenticated;
grant select on public.seo_agent_striking_distance to service_role;

-- ---------------------------------------------------------------------
-- 4. Domain Rating for us and the competitors staff track, weekly
-- ---------------------------------------------------------------------
-- Our domain and the competitors staff still track (active); a competitor staff
-- removed drops out with its history. dr_change compares with compared_date,
-- the latest snapshot of the same domain at least 28 days earlier, to 1 decimal
-- like the Analytics page; both are null until there is one.
create or replace view public.seo_agent_authority with (security_invoker = true) as
select
  s.date,
  s.target,
  c.label,
  s.target = 'mpillow.com'                               as is_own,
  s.value                                                as dr,
  b.date                                                 as compared_date,
  round((s.value - b.value)::numeric, 1)                 as dr_change,
  'Domain Rating by Ahrefs (https://ahrefs.com/)'::text  as credit
from seo_authority_snapshots s
left join seo_competitors c on c.domain = s.target
left join lateral (
  select p.date, p.value
  from seo_authority_snapshots p
  where p.provider = s.provider and p.target = s.target and p.metric = s.metric and p.version = s.version
    and p.date <= s.date - 28
  order by p.date desc
  limit 1
) b on true
where s.provider = 'ahrefs' and s.metric = 'domain_rating' and s.version = 'dr3'
  and (s.target = 'mpillow.com' or c.active);

revoke all on public.seo_agent_authority from anon, authenticated;
grant select on public.seo_agent_authority to service_role;

-- ---------------------------------------------------------------------
-- 5. Links into our pages from other sites, with their referring domain
-- ---------------------------------------------------------------------
-- The one place the referring-domain and lost-link rules above are written, so
-- both backlink views below count the same way.
create or replace view public.seo_referring_links with (security_invoker = true) as
with latest_bing as (
  select greatest(
    (select max(b.last_seen) from seo_backlinks b where b.via = 'bing'),
    (select (r.ok_at at time zone 'UTC')::date from seo_source_runs r where r.source = 'bing')
  ) as pulled_on
),
links as (
  select
    regexp_replace(lower(b.source_host), '^www\.', '')           as domain,
    b.via,
    b.source_url,
    b.first_seen,
    b.last_seen,
    b.via = 'bing' and b.last_seen <= l.pulled_on - 13           as lost
  from seo_backlinks b, latest_bing l
)
select k.domain, k.via, k.source_url, k.first_seen, k.last_seen, k.lost
from links k
where k.domain <> 'mpillow.com'
  and k.domain not like '%.mpillow.com'
  and k.domain not like '%.myshopify.com';

revoke all on public.seo_referring_links from anon, authenticated;
grant select on public.seo_referring_links to service_role;

-- ---------------------------------------------------------------------
-- 6. Referring domains per month: new, lost and live at the month's end
-- ---------------------------------------------------------------------
-- via 'all' counts each domain once across sources; a row per source (bing,
-- gsc_csv, referral) counts only that source's links. A domain is lost when it
-- has Bing links, every one of them is lost, and no other source saw it after
-- Bing last did; it is lost in the month of that last Bing sighting. Only Bing
-- is a full weekly snapshot, so a domain seen only in a CSV or a referral visit
-- is never lost. Same rule as buildReferringDomains in
-- lib/seo-metrics/referring-domains.ts. The first month holds every domain
-- already linking when the pulls began.
create or replace view public.seo_agent_backlinks_monthly with (security_invoker = true) as
with domains as (
  select r.via, r.domain, min(r.first_seen) as first_seen,
         case when bool_and(r.lost) filter (where r.via = 'bing')
              and coalesce(max(r.last_seen) filter (where r.via <> 'bing'), '-infinity'::date)
                  <= max(r.last_seen) filter (where r.via = 'bing')
         then max(r.last_seen) filter (where r.via = 'bing') end as lost_on
  from seo_referring_links r
  group by r.via, r.domain
  union all
  select 'all', r.domain, min(r.first_seen),
         case when bool_and(r.lost) filter (where r.via = 'bing')
              and coalesce(max(r.last_seen) filter (where r.via <> 'bing'), '-infinity'::date)
                  <= max(r.last_seen) filter (where r.via = 'bing')
         then max(r.last_seen) filter (where r.via = 'bing') end
  from seo_referring_links r
  group by r.domain
),
months as (
  select g::date as month, (g + interval '1 month')::date as next_month
  from (select min(r.first_seen) as first_day, max(r.last_seen) as last_day from seo_referring_links r) span,
       generate_series(date_trunc('month', span.first_day), date_trunc('month', span.last_day), interval '1 month') g
)
select
  m.month,
  d.via,
  count(*) filter (where d.first_seen >= m.month and d.first_seen < m.next_month)              as new_domains,
  count(*) filter (where d.lost_on >= m.month and d.lost_on < m.next_month)                    as lost_domains,
  count(*) filter (where d.first_seen < m.next_month and (d.lost_on is null or d.lost_on >= m.next_month)) as live_domains
from months m
cross join domains d
group by m.month, d.via;

revoke all on public.seo_agent_backlinks_monthly from anon, authenticated;
grant select on public.seo_agent_backlinks_monthly to service_role;

-- ---------------------------------------------------------------------
-- 7. Referring domains first seen in the last 90 days
-- ---------------------------------------------------------------------
-- sample_url prefers a link still there, then one a crawler found over a
-- referral visit, then the most recently seen.
create or replace view public.seo_agent_backlinks_new with (security_invoker = true) as
select
  r.domain,
  min(r.first_seen)                                                               as first_seen,
  string_agg(distinct r.via, ', ' order by r.via)                                 as sources,
  (array_agg(r.source_url order by r.lost, r.via = 'referral', r.last_seen desc))[1] as sample_url,
  (case when bool_and(r.lost) filter (where r.via = 'bing')
              and coalesce(max(r.last_seen) filter (where r.via <> 'bing'), '-infinity'::date)
                  <= max(r.last_seen) filter (where r.via = 'bing')
         then max(r.last_seen) filter (where r.via = 'bing') end) is null as live
from seo_referring_links r
group by r.domain
having min(r.first_seen) >= current_date - 90;

revoke all on public.seo_agent_backlinks_new from anon, authenticated;
grant select on public.seo_agent_backlinks_new to service_role;

-- ---------------------------------------------------------------------
-- 8. Search volume: Bing impressions per tracked search, Singapore, last 12 weeks
-- ---------------------------------------------------------------------
-- Bing's own figure for searches on Bing, not Google volume. Google's comes with
-- Keyword Planner (parked).
create or replace view public.seo_agent_keyword_volumes with (security_invoker = true) as
select
  k.keyword,
  k.date                          as week,
  k.country || '/' || k.language  as market,
  k.impressions                   as bing_impressions,
  k.broad_impressions             as bing_broad_impressions
from seo_keyword_metrics k
where k.source = 'bing'
  and k.date > (select max(x.date) from seo_keyword_metrics x where x.source = 'bing') - 84;

revoke all on public.seo_agent_keyword_volumes from anon, authenticated;
grant select on public.seo_agent_keyword_volumes to service_role;

-- ---------------------------------------------------------------------
-- 9. Open issues from our own site audit, one row per page and issue
-- ---------------------------------------------------------------------
-- Pages still in the sitemap. Besides the issues the crawler stores, code
-- duplicate_title marks each page whose title another page shares: status 200,
-- title trimmed and compared ignoring case, as duplicateTitles in
-- lib/seo-metrics/site-health.ts. It is worked out on each read, so it has no
-- since date.
create or replace view public.seo_agent_site_audit_open with (security_invoker = true) as
with titled as (
  select a.url, a.audited_at, btrim(a.title) as title, lower(btrim(a.title)) as title_key
  from seo_site_audits a
  where a.in_sitemap and a.status_code = 200 and btrim(a.title) <> ''
),
shared_titles as (
  select t.title_key, (array_agg(t.title order by t.url))[1] as title, count(*) as pages
  from titled t
  group by t.title_key
  having count(*) >= 2
)
select
  a.url,
  i.issue ->> 'code'            as code,
  i.issue ->> 'detail'          as detail,
  (i.issue ->> 'since')::date   as since,
  a.audited_at
from seo_site_audits a
cross join lateral jsonb_array_elements(a.issues) as i(issue)
where a.in_sitemap
union all
select
  t.url,
  'duplicate_title',
  format('"%s", the title of %s pages', s.title, s.pages),
  null::date,
  t.audited_at
from titled t
join shared_titles s on s.title_key = t.title_key;

revoke all on public.seo_agent_site_audit_open from anon, authenticated;
grant select on public.seo_agent_site_audit_open to service_role;

-- ---------------------------------------------------------------------
-- 10. PageSpeed Insights for the key pages: the latest result per page
-- ---------------------------------------------------------------------
-- performance_score is Lighthouse's 0 to 100 (stored as 0 to 1). field_* is
-- Chrome users' 75th percentile, null when Google has too little traffic.
create or replace view public.seo_agent_page_speed with (security_invoker = true) as
select
  p.date,
  p.url,
  p.strategy,
  round((p.lab_score * 100)::numeric)  as performance_score,
  p.lab_lcp_ms,
  p.lab_cls,
  p.lab_tbt_ms,
  p.field_lcp_ms,
  p.field_inp_ms,
  p.field_cls,
  p.field_category
from seo_page_speed p
where p.date = (select max(x.date) from seo_page_speed x where x.url = p.url and x.strategy = p.strategy);

revoke all on public.seo_agent_page_speed from anon, authenticated;
grant select on public.seo_agent_page_speed to service_role;
