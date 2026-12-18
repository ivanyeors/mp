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
-- A Result whose email has moved since (taken back, or re-linked elsewhere)
-- gets no mark. A link whose Audit Log entry was never written (the write is
-- best-effort) cannot be found here. Only rows whose data is a JSON object
-- are touched, and only a mark not already there is added, so a second run
-- changes nothing. No schema, grant or policy changes.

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
