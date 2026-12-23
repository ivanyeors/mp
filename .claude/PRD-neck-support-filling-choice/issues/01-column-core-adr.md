# Slice 01: Column, core rules, ADR, glossary

Type: AFK
Parent: PRD `neck-support-filling-choice`
User stories covered: 9
Owner review: **supabase/**

## What to build

- Migration: `made_of_item_id bigint null references items(id)` on `filling_template_placements` and `result_filling_placements`, with a partial index on each (`where made_of_item_id is not null`). Additive and idempotent. No backfill.
- `lib/spatial-fillings/core.ts`: `madeOfItemId` on `PillowPlacement`; `made_of_item_id` on `PillowPlacementRow` and `PackLine`; both row mappers; tally by the pair; `stockItemId()`.
- `validatePillowPlacements`: `made_of_item_id` only on a neck support and only a `filling` Item; new option `requireNeckFilling`, off everywhere in this slice. Bolster validation is unchanged.
- ADR 0075 (next free number) and its README line, amendments to ADR 0008, 0045 and 0057, and the `CONTEXT.md` changes listed in the PRD. Text that depends on an unanswered decision is left out and added by the slice that builds it.

## Files

`supabase/migrations/`, `lib/spatial-fillings/{core,index}.ts` and `__tests__/`, `docs/adr/`, `CONTEXT.md`

## Acceptance criteria

- [ ] Rows → placements → rows keeps `made_of_item_id`, and a row without it round-trips to null (test).
- [ ] Two M neck supports made of different fillings give two pack lines; made of the same one, a single line of 2 (test).
- [ ] A recipe with no choice gives the same pack list and the same fingerprint string as before (test against literals recorded on the old code).
- [ ] `made_of_item_id` on a filling, on an Ear Comfort Pad, or naming a non-filling is refused. A null is refused only with `requireNeckFilling`, for each of XS, S, M and L (test).
- [ ] The migration runs twice without error on a local or branch database, and existing rows read null.
- [ ] `pnpm typecheck`, `pnpm test` and `pnpm checks` pass.

## Blocked by

None.
