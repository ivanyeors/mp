# Slice 03: Checks before a sale count the base

Type: AFK
Parent: PRD `altered-fillings-made-when-used`, decision 6
Owner review: touches `lib/staff-orders/**` (money path list). No amount changes. Reviewer verdict required.

## What to build

Every place that compares a build with what is on hand runs slice 01's `drawOnBases` first and compares its `onShelf` with on hand. Each must also read the bases' counts and names (`loadAlterationBases`), since a base need not be in the build.

Find them all (start from `inventory_balances` readers and `findStockShortages` callers); as of 2026-12-23:

- `lib/build-assembly/index.ts` `findStockShortages` (give it the bases, or pool before calling; one way, used by all its callers)
- `app/api/results/[id]/assign/route.ts`, `lib/results/assigned-build.ts`
- `lib/staff-orders/builds.ts` (`buildShortage` and the on-hand map near line 223)
- `lib/shop/customization-inventory.ts` `validateComposedBuild` (its `reserved` holds are pooled the same way: add them to the need before pooling), and any filling option's `stock_available` shown to a shopper or Staff
- `app/api/shop/customize/route.ts`, `lib/configurator/pre-order-persist.ts`, and anything else that hides, greys out or refuses a filling at zero (`lib/shop/recommendation/rules.ts`, `components/shop/customization-steps.tsx` if they read a filling's count)

Rules:

- A shortage is reported on the Item that is actually short. For a base that is short because of altered fillings, the message names both: e.g. "6D S (need 8, have 7; includes 6D Home S, 6D Fold S)". Keep each caller's existing message shape otherwise.
- A stock number shown for an altered filling as "available" is its own count plus what its base has on hand. Where the same screen shows the base too, do not change the base's number.
- Add the callers to a contract check (`lib/spatial-fillings/api-contract.check.ts` is the model): a file that reads `inventory_balances` to judge a build must go through the pooled path, so a new check cannot forget it.

## Acceptance criteria

Base 67 (6D S), altered 110 (6D Home S, own 0), 73 (own 2).

- [ ] Assign of a build needing 1 × 110 succeeds with 110 at 0 and 67 at 1; with 67 at 0 it is refused and the message names 6D S and 6D Home S.
- [ ] A build needing 3 × 67, 1 × 110, 3 × 73: enough with 67 at 5, short by 1 with 67 at 4.
- [ ] The shop check (`validateComposedBuild`) gives the same two answers, and holds on 110 by other shoppers count against 67.
- [ ] A Staff order build is quoted and refused by the same rule.
- [ ] A Neck support made of 110 is judged the same way (it reaches the check as a stock line on 110).
- [ ] A build with no altered filling gets byte-identical answers to before (existing tests untouched).
- [ ] The contract check fails when a new reader skips the pooled path (prove it with the check's own negative case).

## Blocked by

Slice 01.
