# Slice 13 — Refusal wording, and guards whose result is enforced

Type: AFK
Parent: PRD `permissions-view-edit` (open items from slice 04)
Triage: blocked by 05, 06, 07, 08, 12
Status: done 2026-12-21 (built, reviewer passed after round 2. `pnpm test`'s one failure, lint-baseline's root-commit test, comes from the shallow clone and not this slice)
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
- Every other write already acted on its guard's answer. `app/api/results/hold/route.ts` POST is read through `submitResult` (one import deep), but both of `submitResult`'s guards are conditional (`input.responseId`, `handover`), so it is not in the Results row's `staff` list. `app/api/results/hold/__tests__/ownership.test.ts` covers it.

Round 2 made the shared rule (`lib/auth/__tests__/guard-use.ts`) prove that the refusal leaves:

- A returning guard counts only as `const d = await guard(); if (d) return d;` (or `throw d`, or `if (d instanceof NextResponse) return d;`); `if (!access.ok) return access.response;` for `requireResultAccess`; or `if (await guard()) return …;`. The `if` must come next and its branch must be that one exit. `if (d?.status === 401) return d`, `if (!d)`, `if (d && …)`, `if (access.ok && …)` and `if ((await guard()) && …)` fail, in both guard tests.
- A helper passes a refusal on only as itself, as a field (`return { denied }`, acted on by `if (who.denied) return who.denied`), or, for `requireAdminContext`, from a catch that returns it. Two real routes use those shapes: `app/api/results/[id]/paid-in-store/route.ts` and `app/api/results/[id]/customer/unlink/route.ts`.
- A guard inside a helper counts only if it runs on every path through the helper (not in an `if`, `switch`, ternary, `&&`/`||`, loop or catch, and no `return` before it).
- A guard counts only if no awaited call before it may write. Request parsing (`json()`, `formData()`, `text()`, `params`), a Supabase `select` chain without insert, update, upsert, delete or rpc, and functions named `get…` or `load…` count as reads. No real route needed an exception.

Known limits of the guard test:

- A guard inside an `if` in the handler itself still counts. `app/api/mp-config/responses/route.ts` POST guards only an existing row, and is right to.
- Only awaited calls are ordered. A write in a `return` before the guard (`if (!id) return save(body);`) or one not awaited is not seen.
- Reads are known by name. A function named `get…` or `load…` that writes would pass as a read.

## Blocked by

05, 06, 07, 08 and 12: each moves more writes under the guard test and adds route-gate tests, and the wording changes once, after all of them.
