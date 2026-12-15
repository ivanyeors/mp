# 02 — Schema, backfill, and the Pillow on record per person

**Issue:** not filed
**Type:** AFK, owner review (`supabase/`)
**Status:** specified, not started
**Blocked by:** 01
**Labels:** `enhancement`, `area:data`

## Goal

The data can say whose each pillow, bolster, Staff link and fitting is, and one function answers
"what pillows does this account have, and whose". No screen changes yet: every existing Customer
reads exactly as before.

## What to build

- One idempotent migration:
  - `customer_sleepers` (`id`, `customer_id` cascade, `name` 1 to 80 characters, `created_by`
    `customer` | `staff`, `created_at`), unique on `(customer_id, lower(btrim(name)))`.
  - `order_item_sleepers` (`order_item_id`, `unit` ≥ 1, primary key both; `sleeper_id` null for
    the buyer, `on delete restrict`; `answered_by` `customer` | `staff` | `result`; `answered_at`; `removed_at` null, set when the
    Customer removes their answer, the Sleeper kept). A
    trigger or check keeps the Sleeper's Customer the order's Customer.
  - `customer_pillows`: add `sleeper_id` null (cascade); one row per Customer and Sleeper instead
    of the primary key on `customer_id`. Existing rows stay the buyer's.
  - `customer_fittings.sleeper_id` null, `on delete set null`.
  - RLS on with no policy and no grant to client roles, as `customer_pillows` today.
- Backfill, in the same migration: each paid pillow line whose **Result** has
  `data.pillowFor = 'other'` and a name gets that Customer's Sleeper of that name (created once)
  and an `order_item_sleepers` row, `answered_by = 'result'`. `'self'` gets a row with no
  Sleeper. A Result with no answer gets nothing.
- `lib/customer-pillow/`: `loadCustomerPillow` gives one **Pillow on record** per person, the
  buyer first. The precedence inside a person is today's. The choice of which bought pillows,
  link and fittings belong to which person is a pure function with tests; `ownBoughtPillows` and
  the `forOthers` read of `mp_config_responses` go.
- Every writer of `customer_pillows` in `graphify-out/DATA_LAYER.md` takes a Sleeper (null until
  slice 03 passes one).

## Acceptance criteria

- [ ] Test: a Customer with a pillow for themself and one for "Mum" has two pillows on record,
      each drawn from its own order line. The same test fails on today's code, which drops Mum's.
- [ ] Test: a Staff link for a Sleeper does not replace the buyer's pillow, and the reverse.
- [ ] Test: a Customer with no Sleepers and no answers reads the same view as before the change.
- [ ] Test: a fully returned line is nobody's pillow.
- [ ] Test: a row with `removed_at` set is still that Sleeper's pillow for Staff, and is the
      buyer's pillow in the Customer's own view (owner, 2026-12-15).
- [ ] The migration runs twice without error, and a second run backfills nothing.
- [ ] A Sleeper cannot be tied to another Customer's order line.
