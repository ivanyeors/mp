# Slice 02 — Staff work reader and its guarded server action

Type: AFK
Parent: PRD `staff-work-on-results`
Triage: blocked by slice 01 (vocabulary) and `permissions-view-edit` slice 01 (the `users-staff-work` key)
Status: done 2026-12-21 (built, reviewer passed)
User stories covered: 1, 2, 3, 7, 9

## What to build

1. **`lib/staff/staff-work.ts`.** A pure aggregation function over fetched rows (unit-testable without Supabase), plus a thin loader that fetches them with the service-role client. Shapes and rules: PRD "Implementation Decisions › Reader". Two entry points:
   - `staffWorkSummary({ from, to })` → per-profile counts by Kind, Results touched, last worked, grouped by login; a "Nobody chosen" entry per shared login with unattributed rows; totals; `since` (the release cut-over: the earliest `result.*` row written by slice 01's new actions, else null).
   - `staffWorkResults({ from, to, profileId | { memberId, nobodyChosen: true }, cursor })` → that profile's Results, newest first, 25 a page: customer name and email, the Result's bucket (`lib/results` bucket helpers), the kinds and plain-words actions, last time, `nextCursor`.
   - Measured (owner, 2026-12-21): every Result created in range, not a Reorder, counts once as Measured for the Staff profile its Measured by names now; `result.measured_by_*` rows credit nobody.
   - Assist link: Results with `assisted_by_admin_id` count as Other ("Sent the Assist link") under that login's "Nobody chosen" entry unless the login has exactly one live profile.
2. **Server action** `app/[lang]/settings/users/staff-work-actions.ts` (`"use server"`): `loadStaffWorkSummary`, `loadStaffWorkResults`, each `requireAdmin("users-staff-work")` (existing guard name, so the regex guard tests see it). Widen the Users row of `lib/auth/__tests__/page-keys-by-route.test.ts` to accept `users-staff-work` (and the tab keys the View/Edit PRD adds) in the users folder.
3. **No snapshots.** The reader returns plain-words actions, never audit `before`/`after`. If any snapshot ever reaches the panel, pass it through `auditWithoutCost` (`lib/auth/audit-diff.ts`) for a viewer without `costings`.
4. **Plain-words labels** for every action in one map (e.g. `result.assign` → "Saved the build", `result.request_payment` → "Asked for payment"). The panel (slice 03) shows these.
5. **From the slice 01 review (2026-12-21).** Count each Result once per Staff profile and Kind even when one action has two rows (two first autosaves at once can both write `result.measured_by_set`). A Staff Draft that was never submitted still counts as Measured: show it, its Result status says Draft. Paired builds write one row per Result (cancel and delete included after round 2), so pair them by the Results' pair link, not by reading `after`. `result.measurements_edit` holds only the changed key names, never answers.

## Acceptance criteria

- [ ] `lib/staff/__tests__/staff-work.test.ts`: counts by Kind; one Result with several actions counts once in "Results" and once per Kind; "Nobody chosen" bucket per shared login; personal login rows land on its profile; Measured follows the Result's current Measured by and moves when it is changed; a Paired build counts as one Result, shown once with a paired flag, though both of its Results have audit rows (design-roles.md owner answer 2); archived profile keeps its name; deleted Result has no link; pagination cursor is stable across equal timestamps.
- [ ] Action test: both actions throw/403 for a custom role with `users-roles` and `results` but not `users-staff-work`; served for Owner/Admin (`grants_all`).
- [ ] Every action in slice 01's vocabulary has a label (test iterates the vocabulary).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test lib/staff lib/auth app/[lang]/settings/users`, `pnpm checks <changed files>` pass.

## Counting rules settled in review (2026-12-21)

- **Paired build.** Every audit row on a paired Result records `after.paired_build_id` (the anchor), and delete and cancel pass the pre-delete value. The reader folds on the recorded anchor, then `paired_with`, then the live column. Known limit: a Mbolster later deleted whose only in-range rows were written before the pair existed (or before this recording) can still count as its own Result.
- **No Staff profile on a row.** Credited by the profiles live on that login when the row was written: one live profile gets it; two or more, or none, go to the login's unattributed entry. `recordedSince` drives only the history callout. `nobodyChosen` counts every unattributed entry, "No Staff profile" included.
- **Measured by** (owner, 2026-12-21: Admins choose who did the customisation). Measured counts from the Result's Measured by column as it is now, at the Result's `created_at`; `result.measured_by_*` audit rows credit nobody. Changing Measured by moves the credit for every range.

## Blocked by

- Slice 01 (vocabulary and helper).
- `permissions-view-edit` slice 01 (catalog key `users-staff-work`).
