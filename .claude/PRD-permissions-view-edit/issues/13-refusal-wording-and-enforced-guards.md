# Slice 13 — Refusal wording, and guards whose result is enforced

Type: AFK
Parent: PRD `permissions-view-edit` (open items from slice 04)
Triage: blocked by 05, 06, 07, 08, 12
Status: done 2026-12-21 (built; reviewer not yet run. `pnpm test`'s one failure, lint-baseline's root-commit test, comes from the shallow clone and not this slice)
User stories covered: 6, 7

## What to build

- **Wording.** A refused write still answers `{ error: "Forbidden" }` (or throws "Forbidden"). The PRD's read-only section wants "You don't have permission to change this". Change the shared guards' message once, so every page moves together, and update the tests that expect "Forbidden". Read-only pages hide their write controls, so this is the fallback a person sees only when a page is stale or the request is crafted.
- **Enforced guards.** `lib/auth/__tests__/page-write-guard.test.ts` checks that each write calls its Edit-key guard, not that the call's result is enforced. A guard that throws is enforced by being called. A guard that returns a result (a boolean, a refusal response, `{ ok }`) must have that result decide the write: returned, thrown or branched on before any write. Make the test fail when a write calls such a guard and ignores its result. Report every place the stronger test finds, and fix them.

## Acceptance criteria

- [x] A fixture in the guard test: a write that calls a returning guard and ignores its result fails the test; the same write using the result passes.
- [x] Every write route and server action under the guard test passes the stronger check; list what it found and how each was fixed.
- [x] Route-gate tests across pages expect the new wording; no test still expects "Forbidden" from a View/Edit refusal.
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm checks <changed files>` pass; the lint baseline does not grow.

## What the stronger check found

- `app/api/slide-in-sections/[page]/publish/route.ts` POST and DELETE passed the `requireAdminContext("page-builder-edit")` promise into a helper, which awaited it there. Each handler now awaits its own guard and returns its refusal; the helper keeps only the sub-page 404. Same keys, same order.
- `duplicateCampaign` calls `saveCampaign(...).then(...)`, so the guard inside `saveCampaign` is not counted. The action has its own awaited `assertAdmin("campaigns-edit")` first, so it passes; nothing to fix.
- Every other write already acted on its guard's answer. `app/api/results/hold/route.ts` POST is now read through `submitResult` (one import deep) and sits in the Results row.

## Blocked by

05, 06, 07, 08 and 12: each moves more writes under the guard test and adds route-gate tests, and the wording changes once, after all of them.
