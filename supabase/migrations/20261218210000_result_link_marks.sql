-- Marks on Results a Staff link gave another account's email or phone
-- (PRD-customer-account-view slice 01b; ADR 0051 amendment; CONTEXT.md,
-- "Continue link").
--
-- Since slice 01b the link route (app/api/results/[id]/customer/route.ts)
-- writes, in the same guarded update that changes the Result:
--
--   data.linkedEmail  the email the link gave, when it changed the email
--   data.linkedPhone  the phone the link filled in, when the Result had none
--
-- While a Result's email still equals its linkedEmail, whoever opens it by its
-- Result access token alone is sent neither its email nor its phone; a save
-- that moves the email clears a phone still equal to linkedPhone and drops
-- both marks.
--
-- Links made before then wrote no mark. This backfills them from the
-- `result.customer_link` Audit Log entries, which every version of the route
-- wrote with entity_type 'result', entity_id the Result's id,
-- before.customer_email the email it had, and after.customer_email (present
-- only when the link set the email) and after.customer_phone (present only
-- when the link filled in a phone the Result did not have).
--
--   linkedEmail  set when some link entry changed the email (after differs
--                from before, compared trimmed and lower-cased) and the
--                Result's email now still equals the email that link set
--   linkedPhone  set when some link entry filled in a phone and the Result's
--                phone now still equals it
--
--   companion    an Mbolster a later hold paired with a linked Result
--                (paired_build_id = the anchor's id) has no link entry of its
--                own; it takes the anchor's marks when its email equals the
--                anchor's linkedEmail, as app/api/results/hold/submit.ts gives
--                them to a companion it makes now
--
-- A Result whose email has moved since (taken back, or re-linked elsewhere)
-- gets no mark. A link whose Audit Log entry was never written (the write is
-- best-effort) cannot be found here. Only rows whose data is a JSON object
-- are touched, and only a mark not already there is added, so a second run
-- changes nothing. No schema, grant or policy changes.
--
-- A mark is not a change to the Result. updated_at orders the Results list and
-- dates when a card request lapses (app/api/results/[id]/card-hold,
-- lib/results/card-request-expire.ts); last_moved_at moves on any change to a
-- Draft's data and dates a Dropped Result. Both triggers that stamp them are
-- off for these updates, as in 20261217140000_customisation_dropped_filter.sql.
-- Run as one transaction, as migrations are, ALTER TABLE holds its lock on the
-- table until the end, so no other write runs while they are off. The other
-- update triggers on the table react only to status, payment_intent_id and
-- order_id, which these updates leave alone.

alter table public.mp_config_responses disable trigger trg_mp_config_responses_updated_at;
alter table public.mp_config_responses disable trigger trg_stamp_result_moved;

update public.mp_config_responses r
set data = r.data || jsonb_build_object('linkedEmail', lower(btrim(r.customer_email, E' \t\r\n\f')))
where jsonb_typeof(r.data) = 'object'
  and not (r.data ? 'linkedEmail')
  and nullif(btrim(r.customer_email, E' \t\r\n\f'), '') is not null
  and exists (
    select 1
    from public.admin_audit_log l
    where l.action = 'result.customer_link'
      and l.entity_type = 'result'
      and l.entity_id = r.id::text
      and jsonb_typeof(l.after -> 'customer_email') = 'string'
      and lower(btrim(l.after ->> 'customer_email', E' \t\r\n\f'))
        = lower(btrim(r.customer_email, E' \t\r\n\f'))
      and lower(btrim(l.after ->> 'customer_email', E' \t\r\n\f'))
        is distinct from nullif(lower(btrim(l.before ->> 'customer_email', E' \t\r\n\f')), '')
  );

update public.mp_config_responses r
set data = r.data || jsonb_build_object('linkedPhone', r.customer_phone)
where jsonb_typeof(r.data) = 'object'
  and not (r.data ? 'linkedPhone')
  and r.customer_phone is not null
  and exists (
    select 1
    from public.admin_audit_log l
    where l.action = 'result.customer_link'
      and l.entity_type = 'result'
      and l.entity_id = r.id::text
      and jsonb_typeof(l.after -> 'customer_phone') = 'string'
      and l.after ->> 'customer_phone' = r.customer_phone
  );

update public.mp_config_responses m
set data = jsonb_strip_nulls(jsonb_build_object(
      'linkedEmail', a.data -> 'linkedEmail',
      'linkedPhone', a.data -> 'linkedPhone')) || m.data
from public.mp_config_responses a
where m.paired_build_id = a.id
  and m.id <> a.id
  and jsonb_typeof(m.data) = 'object'
  and not (m.data ? 'linkedEmail')
  and jsonb_typeof(a.data -> 'linkedEmail') = 'string'
  and lower(btrim(m.customer_email, E' \t\r\n\f'))
    = lower(btrim(a.data ->> 'linkedEmail', E' \t\r\n\f'));

alter table public.mp_config_responses enable trigger trg_stamp_result_moved;
alter table public.mp_config_responses enable trigger trg_mp_config_responses_updated_at;
