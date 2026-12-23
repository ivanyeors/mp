# 02 — Home visit Service fee in Costings

## Parent

[PRD — Home visits](../home-visits-prd.md), decision D9. Money path: read `.claude/rules/money.md`,
ADR 0024 and ADR 0064 first.

## What to build

A fourth **Service fee**, `home_visit`, set in Costings like the others, quoted to the customer
when they book a **Home visit** and collected in person with a **Staff order**. Nothing is
charged online and no checkout path changes.

- Migration `supabase/migrations/<after 20261223130000>_home_visit_service_price.sql`: widen the
  `service_prices.key` CHECK to include `home_visit` and insert the row at **0 SGD** if absent.
  Additive only (no DROP TABLE; the constraint swap is fine). Follow the repository's SQL test
  convention if the existing service price migrations have one.
- `lib/pricing/service-prices.ts`: `home_visit` in `SERVICE_KEYS`, label "Home visit fee", SKU
  `SERVICE-HOME-VISIT`.
- **Deploy order matters.** Migrations reach the live database by hand, after the code is
  staged. `parseServicePrices` throws today when a key has no row; with this change a missing
  `home_visit` row must read as **0**, not throw, and the three existing keys must keep
  throwing when missing. Test both.
- Costings → Service fees shows and saves the new row like the others. Staff can add it as a
  service line on a **Staff order** wherever the other service fees can be added
  (`lib/pricing/service-lines.ts`).
- `lib/pricing/service-copy.ts`: a `homeVisitFee` value and placeholder (`{homeVisitFee}`),
  default `$0`, so sub-page copy can quote it.
- `loadHomeVisitFee(admin): Promise<number>` (0 when the row is missing or the read fails) for
  the booking route, the booking page and the marketing surfaces.
- A fee of 0 must never produce a $0 line on an order or a "$0" promise in copy: callers
  treat 0 as "no home visit fee".

## Acceptance criteria

- [ ] Migration is additive, idempotent, and seeds `home_visit` at 0
- [ ] Missing `home_visit` row reads as 0; a missing existing key still throws (tests)
- [ ] Costings lists, edits and saves the Home visit fee (test at the level the other fees are tested)
- [ ] A Staff order can carry the Home visit fee as a service line when it is above 0
- [ ] `{homeVisitFee}` interpolates; default value present
- [ ] `loadHomeVisitFee` returns 0 on a missing row and on a read error
- [ ] `pnpm typecheck`, `pnpm lint`, the pricing and staff-order tests, and `pnpm checks` pass

## Blocked by

None.
