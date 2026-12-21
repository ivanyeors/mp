# Slice 01 — Record every Staff action on a Result, naming the Staff profile

Type: AFK
Parent: PRD `staff-work-on-results`
Triage: ready (owner decision 2, 2026-12-21)
Status: done 2026-12-21 (money reviewer: done after round 3; partner rows only when the cascade really ended the partner)
User stories covered: 5, 6, 8
Owner review: **money** (`app/api/results/*/request-payment/**`, `app/api/staff-orders/**`, `app/api/shop/orders/*/cancel/**`), so it needs the `reviewer` subagent. It only adds an audit write after each existing change.

## What to build

1. **Profile on every audit row.** `lib/auth/audit.ts` resolves `actor_profile_id` with `actingProfile(memberId)` (`lib/staff/working-as.ts`) instead of `getWorkingAs`. Find audit callers that build `actor` without `memberId` on Result paths and pass it.
2. **One helper.** `lib/results/staff-work-record.ts` exports the closed action vocabulary (PRD "Action vocabulary"), its Kind map (Measured / Built / Payment / Other), and `recordResultWork({ ctx, resultIds, action, before?, after? })`, which writes one `admin_audit_log` row per Result id through `adminActionRecorded` with `entity_type = 'mp_config_response'`. Best-effort: it never throws and never fails the request.
3. **Write it on every gap** (research `../research/attribution.md` §4 rows 1, 3, 4, 5, 7, 8, 9, 13, 16, 17, 18, 19). Read each route before editing; record after the change succeeds, once per Result changed (both Results of a pair). In `POST /api/mp-config/responses`, record only for a Staff session and never for a Draft autosave: `result.measured_by_set` on create when a profile is stamped, `result.measured_by_change` when it changes on an existing row, `result.send_to_build_team` when Staff finalize, `result.measurements_edit` / `result.location_change` on a non-Draft Result.
4. **Existing writers stay as they are** (`result.cancel`, `result.filling_mix.save`, `result.finish_order`, `result.archive`/`unarchive`, `result.delete` already use `mp_config_response`; `result.customer_link`/`unlink` keep `entity_type = 'result'`). The vocabulary lists them so the reader can count them.
5. **Glossary.** Add **Staff work** and **Kind of work** to `CONTEXT.md`; amend **Staff profile** (the Audit Log names a personal login's one profile too).

## Acceptance criteria

- [ ] `lib/results/__tests__/staff-work-record-coverage.test.ts` (AST, modelled on `lib/auth/__tests__/customers-write-guard.test.ts`): every exported write handler in the PRD's folder list calls `recordResultWork` or is a named exception with its reason. Shown failing on the old code (it lists `assign`, `reconfigure`, `request-payment`, `card-request`, `finish`, `mp-config-link`, `cancel`, …).
- [ ] `lib/auth/__tests__/audit.test.ts`: personal login, no cookie → `actor_profile_id` is its profile; shared login, no cookie → null; shared login with a valid cookie → that profile.
- [ ] Route tests (mocked Supabase, as the existing route tests do) for at least `assign`, `request-payment`, `mp-config/responses` (Staff finalize writes `result.send_to_build_team`; a guest autosave and a Staff Draft autosave write nothing), `staff-orders/from-result` (a Result-keyed row per Result as well as the `order.*` row), and `shop/orders/[id]/cancel` on an unpaid in-store Order.
- [ ] A failing audit insert does not change any route's response (one test).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test lib/results lib/auth app/api/results app/api/staff-orders app/api/mp-config`, `pnpm checks <changed files>` pass; the lint baseline does not grow.
- [ ] `reviewer` subagent verdict recorded.

## Blocked by

None.
