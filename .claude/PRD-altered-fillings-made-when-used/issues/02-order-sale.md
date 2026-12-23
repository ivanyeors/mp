# Slice 02: An Order's sale makes the missing pouches from the base

Type: AFK
Parent: PRD `altered-fillings-made-when-used`, decisions 1, 4, 5
Owner review: **money path** (stock taken for a paid Order). Reviewer verdict required.

## What to build

- A new migration that replaces `public.deduct_order_stock(uuid, jsonb, jsonb)` (same signature, same grants, same return values; start from `20261223100000_deduct_order_stock.sql` and keep every line of its claim and Variant logic). After the sale rows are inserted, and in the same transaction:
  1. Find the altered fillings among `p_rows`: `items.category = 'filling'` with `alteration_of_item_id` not null and pointing at an existing Item.
  2. Take `pg_advisory_xact_lock` for each, in Item id order, before reading its count.
  3. For each: `taken` = pieces this call took of it; `own_after` = sum of its ledger now (the new sale rows included); `make = least(taken, greatest(0, -own_after))`.
  4. Where `make > 0`, insert two `assemble` rows: `+make` on the altered Item with `metadata.converted_from_item_id`, `−make` on the base with `metadata.converted_to_item_id`; both carry `order_id` and `made_when_used: true`.
  The "already has sale rows" guard reads `reason = 'sale'` only, so these rows never trip it. Header comment in the file's existing style: what it does, that it stores nothing new, that it is safe to apply before the code, idempotent.
- `lib/supabase/__tests__/fake-admin.ts`: the fake `deduct_order_stock` follows the same rule, using slice 01's pure function, so route tests see what live will do.
- A check that the SQL and slice 01's function agree: extend `supabase/tests/deduct-order-stock/` (and its script) with the cases below against a real Postgres, including two calls for different Orders taking the last ready-made pouch.
- Restock is **not** changed. Add tests that pin it: restocking an Order whose altered pouch was made when used puts `+n` on the altered Item, nothing on the base, on both the Result path (`resultRestockTransactions`, which reads `reason = 'sale'` rows only) and the Variant path.
- `lib/ledger-writers.check.ts` and slice 01's check: still pass; no new TypeScript writer of the ledger.
- `docs/data-flows/purchases-to-inventory.md`: the sale step says what it writes for an altered filling.

## Acceptance criteria

Base 67, altered 110 (own 0), 73 (own 2).

- [ ] An Order taking 1 of 110 writes: sale −1 on 110, assemble +1 on 110, assemble −1 on 67. On hand: 110 stays 0, 67 drops 1.
- [ ] An Order taking 3 of 73 writes sale −3 on 73 and a conversion of 1; 73 ends at 0, 67 drops 1.
- [ ] An Order taking 1 of 73 with 2 on hand writes no conversion.
- [ ] 110 at −4 before: the Order's conversion is 1 (110 ends at −4), not 5.
- [ ] Base at 0: the sale still succeeds and 67 goes to −1 (stock can go negative).
- [ ] The same Order delivered twice (`already_deducted`) writes nothing the second time; an error rolls back sale rows, conversions and the claim together.
- [ ] Two Orders at once, one ready-made 73 left, each taking 1: exactly one conversion in total, 73 ends at 0, 67 drops 1.
- [ ] A Neck support made of 110 (stock line on 110 with `made_into_item_id`) follows the same rule.
- [ ] Restock tests above pass; `app/api/stripe/webhook/__tests__/stock-once.test.ts` and `confirm-once.test.ts` pass unchanged in meaning.
- [ ] No price, total or COGS test changes.

## Blocked by

- Slice 01.
- **Release:** apply the migration to live before the build is promoted (owner's word needed; never applied by a worker).
