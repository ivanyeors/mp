-- Complete an Email campaign, and freeze its final results (ADR 0073;
-- PRD-campaign-completion; owner, 2026-12-21: "we need a definitive
-- completion so that we can measure our campaign performance").
--
-- 1. `email_campaigns.completed_at`: when a person completed a started
--    campaign (or archived one). For good: the guard sets it to the database
--    clock once the row is locked, refuses clearing or moving it, and in the same row turns Keep
--    sending and the Holdout off. Only a started campaign (`locked_at`) can
--    be completed, and a completed one can't keep sending (two checks).
--    Archiving a started campaign completes it at the same moment. Rows
--    archived before this migration are left as they are: nothing here
--    rewrites a stored row.
--
-- 2. marketing_campaign_blocker(): `campaign_completed`, right after
--    `campaign_archived`, before anything about the person. A new Wave, a
--    retried failure and the daily Keep sending job all stop on it.
--    claim_marketing_campaign_send() takes a share lock on the campaign row
--    before it reads the rule, so a claim and a completion never overlap: a
--    send claimed before the completion goes out and counts, and nothing is
--    claimed after it.
--
-- 3. email_campaign_stats gains `completed_at` and `results_final_at`: the
--    later of the completion and 30 days after its last email (a sent,
--    bounced, complained or held-out row, or a pending one: an email still
--    going out when it was completed is marked sent after it, so its 30 days
--    count from its claim until then). Null while it is not completed.
--
-- 4. email_campaign_final_results: a completed campaign's numbers once its
--    results have closed, its `email_campaign_stats` row and its
--    `email_campaign_stage_results` rows as JSON, with when they were
--    counted. Written once by freeze_email_campaign_results(), never
--    updated: a refund, click or unsubscribe after the close does not move
--    them. The daily job calls it, and so do *Complete* and the campaign
--    pages (lib/email-campaigns/store.ts `freezeDueResults`).
--
-- Everything stays server-only. Idempotent.

-- ---------------------------------------------------------------------
-- 1. Completed, for good
-- ---------------------------------------------------------------------
alter table public.email_campaigns
  add column if not exists completed_at timestamptz null;

comment on column public.email_campaigns.completed_at is
  'When a person completed this started campaign, or archived it (ADR 0073). Set by the database clock, never cleared or moved. The claim rule sends nothing after it.';

alter table public.email_campaigns drop constraint if exists email_campaigns_completed_started;
alter table public.email_campaigns add constraint email_campaigns_completed_started
  check (completed_at is null or locked_at is not null);

alter table public.email_campaigns drop constraint if exists email_campaigns_completed_sends_nothing;
alter table public.email_campaigns add constraint email_campaigns_completed_sends_nothing
  check (completed_at is null or not keep_sending);

-- As 20261101081436, with the completion at the end.
create or replace function public.email_campaigns_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.locked_at is not null and (
       new.subject is distinct from old.subject
    or new.preheader is distinct from old.preheader
    or new.body is distinct from old.body
    or new.content is distinct from old.content
    or new.greeting is distinct from old.greeting
    or new.button_label is distinct from old.button_label
    or new.button_target is distinct from old.button_target
    or new.button_url is distinct from old.button_url
    or new.audience is distinct from old.audience
    or new.segment_id is distinct from old.segment_id
    or new.exclude_segment_ids is distinct from old.exclude_segment_ids
    or new.include_unengaged is distinct from old.include_unengaged
    or new.locked_at is distinct from old.locked_at
  ) then
    raise exception 'This campaign has started sending, so its email and audience cannot change. Duplicate it to send a changed one.'
      using errcode = 'check_violation';
  end if;

  -- ADR 0073: completed once, for good.
  if old.completed_at is not null and new.completed_at is distinct from old.completed_at then
    raise exception 'This campaign is completed: it sends no more, and that cannot be undone. Duplicate it to send it again.'
      using errcode = 'check_violation';
  end if;

  -- Archiving a started campaign completes it.
  if old.archived_at is null and new.archived_at is not null
     and new.locked_at is not null and new.completed_at is null then
    new.completed_at := clock_timestamp();
  end if;

  -- Completing: the database's clock, and nothing left to send by itself.
  -- clock_timestamp(), not now(): this trigger runs once the row's lock is
  -- held, after every claim the update waited for has committed, so the
  -- completion is dated after each of them. now() is when the update
  -- started, before a claim that slipped in while it waited.
  if old.completed_at is null and new.completed_at is not null then
    new.completed_at := clock_timestamp();
    new.keep_sending := false;
    new.keep_sending_paused_at := null;
    new.keep_sending_paused_reason := null;
    new.keep_sending_segments := null;
    new.holdout_at := null;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. The rule: `campaign_completed`, and the claim waits on the campaign
-- ---------------------------------------------------------------------
-- As 20261101081436, with `campaign_completed`.
create or replace function public.marketing_campaign_blocker(
  p_customer_id  uuid,
  p_campaign_id  uuid,
  p_retry_failed boolean default false
)
returns text
language sql
stable
security invoker
set search_path = public
as $$
  select case
    when e.id is null then 'unknown_campaign'
    when e.archived_at is not null then 'campaign_archived'
    when e.completed_at is not null then 'campaign_completed'
    when c.id is null then 'not_found'
    when e.audience = 'imported_not_signed_in' and m.customer_id is null then 'not_migrated'
    when e.audience = 'imported_not_signed_in' and m.claimed_at is not null then 'claimed'
    when c.marketing_email = 'unsubscribed' then 'unsubscribed'
    when exists (
      select 1 from customer_campaign_sends s
       where s.customer_id = k.id
         and (s.status in ('bounced', 'complained') or s.bounced_at is not null or s.complained_at is not null)
    ) then 'suppressed'
    when c.marketing_email <> 'subscribed' then 'not_subscribed'
    when own.status = 'failed' and not coalesce(p_retry_failed, false) then 'failed'
    when own.status = 'held_out' then 'held_out'
    when own.status is not null and own.status <> 'failed' then 'already_sent'
    when not e.include_unengaged
     and coalesce((select o.unengaged from admin_customer_overview o where o.id = k.id), false) then 'unengaged'
    when public.marketing_rest_until(k.id) is not null then 'resting'
    else null
  end
  from (select p_customer_id as id) k
  left join email_campaigns e on e.id = p_campaign_id
  left join customers c on c.id = k.id
  left join migrated_customers m on m.customer_id = c.id
  left join customer_campaign_sends own
    on own.customer_id = k.id and own.template = 'campaign:' || p_campaign_id::text;
$$;

revoke execute on function public.marketing_campaign_blocker(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.marketing_campaign_blocker(uuid, uuid, boolean) to service_role;

-- As 20261031162653, with a share lock on the campaign row before the rule
-- is read. A completion (an UPDATE of that row) waits for a claim in flight
-- to commit, and a claim that starts while a completion is in flight waits
-- for it, then reads `campaign_completed`.
create or replace function public.claim_marketing_campaign_send(
  p_customer_id  uuid,
  p_campaign_id  uuid,
  p_wave         text,
  p_retry_failed boolean default false
)
returns table (send_id uuid, blocker text, email text, first_name text, last_name text, locale text, unclaimed_migrated boolean)
language plpgsql
volatile
security invoker
set search_path = public
as $$
declare
  v_blocker  text;
  v_id       uuid;
  v_template text := 'campaign:' || p_campaign_id::text;
  v_stage    text;
  v_holdout  boolean;
begin
  if p_wave is null or p_wave !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$' then
    raise exception 'A wave is 1 to 32 letters, digits, - or _, starting with a letter or digit (not %)',
      coalesce(p_wave, 'null') using errcode = 'invalid_parameter_value';
  end if;

  -- Two campaigns claiming one person at once: the second waits here, then
  -- reads the first's `pending` row as a marketing email and rests them.
  perform 1 from customers where id = p_customer_id for update;

  -- ADR 0073: never claim across a completion (or an archive).
  perform 1 from email_campaigns where id = p_campaign_id for share;

  v_blocker := marketing_campaign_blocker(p_customer_id, p_campaign_id, p_retry_failed);
  if v_blocker is not null then
    return query select null::uuid, v_blocker, null::text, null::text, null::text, null::text, null::boolean;
    return;
  end if;

  -- Slice 11: their stage now, as the Customers list shows it.
  select o.lifecycle_stage into v_stage
    from admin_customer_overview o
   where o.id = p_customer_id;

  if coalesce(p_retry_failed, false) then
    update customer_campaign_sends s
       set status = 'pending',
           wave = p_wave,
           sent_at = now(),
           attempts = s.attempts + 1,
           last_error = null,
           provider_message_id = null,
           stage_at_send = v_stage
     where s.customer_id = p_customer_id
       and s.template = v_template
       and s.status = 'failed'
    returning s.id into v_id;
  else
    select e.holdout_at is not null into v_holdout
      from email_campaigns e
     where e.id = p_campaign_id;

    if coalesce(v_holdout, false) and public.campaign_holdout_bucket(p_customer_id) < 10 then
      insert into customer_campaign_sends (customer_id, template, campaign_id, wave, status, stage_at_send)
      values (p_customer_id, v_template, p_campaign_id, p_wave, 'held_out', v_stage)
      on conflict (customer_id, template) do nothing
      returning id into v_id;
      return query select null::uuid,
                          case when v_id is null then 'already_sent' else 'held_out' end,
                          null::text, null::text, null::text, null::text, null::boolean;
      return;
    end if;

    insert into customer_campaign_sends (customer_id, template, campaign_id, wave, status, stage_at_send)
    values (p_customer_id, v_template, p_campaign_id, p_wave, 'pending', v_stage)
    on conflict (customer_id, template) do nothing
    returning id into v_id;
  end if;

  if v_id is null then
    return query select null::uuid, 'already_sent'::text, null::text, null::text, null::text, null::text, null::boolean;
    return;
  end if;

  return query
    select v_id, null::text, c.email, c.first_name, c.last_name, c.locale,
           (m.customer_id is not null and m.claimed_at is null)
      from customers c
      left join migrated_customers m on m.customer_id = c.id
     where c.id = p_customer_id;
end;
$$;

revoke execute on function public.claim_marketing_campaign_send(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.claim_marketing_campaign_send(uuid, uuid, text, boolean) to service_role;

-- ---------------------------------------------------------------------
-- 3. When the results close
-- ---------------------------------------------------------------------
-- As 20261031162653, with two columns appended.
create or replace view public.email_campaign_stats with (security_invoker = true) as
select
  e.id as campaign_id,
  count(s.id) filter (where s.status in ('sent', 'bounced', 'complained'))       as handed,
  count(s.id) filter (where s.bounced_at is not null)                            as bounced,
  count(s.id) filter (where s.complained_at is not null)                         as complained,
  count(s.id) filter (where s.status = 'failed')                                 as failed,
  count(s.id) filter (where s.status = 'pending')                                as pending,
  count(distinct s.wave) filter (where s.status <> 'held_out')                   as waves,
  min(s.sent_at) filter (where s.status in ('sent', 'bounced', 'complained'))    as first_sent_at,
  max(s.sent_at) filter (where s.status in ('sent', 'bounced', 'complained'))    as last_sent_at,
  (select count(*) from public.customer_claim_links l
    where l.template = 'campaign:' || e.id::text and l.first_clicked_at is not null) as link_clicks,
  count(s.id) filter (where s.first_clicked_at is not null)                      as clicked,
  coalesce(sum(s.clicks), 0)                                                     as clicks,
  (select count(distinct ev.customer_id)
     from public.customer_consent_events ev
     join public.customer_campaign_sends cs on cs.id = ev.campaign_send_id
    where cs.campaign_id = e.id
      and ev.to_state = 'unsubscribed'
      and ev.source = 'unsubscribe_link')                                        as unsubscribed,
  -- Slice 11.
  count(o.send_id) filter (where not o.held_out and o.purchases > 0)            as bought,
  count(o.send_id) filter (where not o.held_out and o.bought_after_click)        as bought_after_click,
  coalesce(sum(o.spent) filter (where not o.held_out), 0)::numeric(12,2)         as bought_total,
  count(o.send_id) filter (where not o.held_out and o.counting)                  as counting,
  count(s.id) filter (where s.status = 'held_out')                               as held_out,
  -- ADR 0073.
  e.completed_at,
  case when e.completed_at is not null then
    greatest(
      e.completed_at,
      max(s.sent_at) filter (where s.status in ('sent', 'bounced', 'complained', 'held_out', 'pending')) + interval '30 days'
    )
  end                                                                            as results_final_at
from public.email_campaigns e
left join public.customer_campaign_sends s on s.campaign_id = e.id
left join public.email_campaign_send_outcomes o on o.send_id = s.id
group by e.id;

revoke all on public.email_campaign_stats from anon, authenticated;
grant select on public.email_campaign_stats to service_role;

-- ---------------------------------------------------------------------
-- 4. Final results, written once
-- ---------------------------------------------------------------------
create table if not exists public.email_campaign_final_results (
  campaign_id   uuid primary key references public.email_campaigns(id) on delete cascade,
  -- `results_final_at` when it was written: the close it waited for.
  final_at      timestamptz not null,
  counted_at    timestamptz not null default now(),
  -- Its email_campaign_stats row.
  stats         jsonb not null,
  -- Its email_campaign_stage_results rows, by cohort and stage.
  stage_results jsonb not null default '[]'::jsonb,
  constraint email_campaign_final_results_counted_after_close check (counted_at >= final_at),
  constraint email_campaign_final_results_stats_object check (jsonb_typeof(stats) = 'object'),
  constraint email_campaign_final_results_stage_array check (jsonb_typeof(stage_results) = 'array')
);

comment on table public.email_campaign_final_results is
  'A completed Email campaign''s Final results (ADR 0073): its email_campaign_stats row and email_campaign_stage_results rows once the 30 days after its last email were over. Written once by freeze_email_campaign_results(); never updated.';

alter table public.email_campaign_final_results enable row level security;
revoke all on public.email_campaign_final_results from public, anon, authenticated, service_role;
grant select, insert on public.email_campaign_final_results to service_role;

create or replace function public.email_campaign_final_results_fixed()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'Final results are written once and never changed.'
    using errcode = 'check_violation';
end;
$$;

drop trigger if exists trg_email_campaign_final_results_fixed on public.email_campaign_final_results;
create trigger trg_email_campaign_final_results_fixed
before update on public.email_campaign_final_results
for each row execute function public.email_campaign_final_results_fixed();

-- Writes the Final results of every completed campaign (or the one named)
-- whose results have closed and that has none yet. Returns how many it wrote.
-- Each campaign's numbers are read by its id, so the views compute only it.
create or replace function public.freeze_email_campaign_results(p_campaign_id uuid default null)
returns integer
language plpgsql
volatile
security invoker
set search_path = public
as $$
declare
  v_id      uuid;
  v_written integer := 0;
  v_one     integer;
  -- The clock, as the guard dates a completion: a campaign completed
  -- earlier in this transaction is past its close when it has one.
  v_now     timestamptz := clock_timestamp();
begin
  for v_id in
    select e.id
      from email_campaigns e
      left join customer_campaign_sends s
        on s.campaign_id = e.id
       and s.status in ('sent', 'bounced', 'complained', 'held_out', 'pending')
     where e.completed_at is not null
       and (p_campaign_id is null or e.id = p_campaign_id)
       and not exists (select 1 from email_campaign_final_results f where f.campaign_id = e.id)
     group by e.id, e.completed_at
    having greatest(e.completed_at, max(s.sent_at) + interval '30 days') <= v_now
  loop
    insert into email_campaign_final_results (campaign_id, final_at, counted_at, stats, stage_results)
    select st.campaign_id,
           st.results_final_at,
           v_now,
           to_jsonb(st),
           coalesce((select jsonb_agg(to_jsonb(r) order by r.cohort, r.stage)
                       from email_campaign_stage_results r
                      where r.campaign_id = v_id), '[]'::jsonb)
      from email_campaign_stats st
     where st.campaign_id = v_id
       and st.results_final_at <= v_now
    on conflict (campaign_id) do nothing;
    get diagnostics v_one = row_count;
    v_written := v_written + v_one;
  end loop;
  return v_written;
end;
$$;

revoke execute on function public.freeze_email_campaign_results(uuid) from public, anon, authenticated;
grant execute on function public.freeze_email_campaign_results(uuid) to service_role;
