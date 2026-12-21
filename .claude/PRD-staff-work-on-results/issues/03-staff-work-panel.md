# Slice 03 — Staff work panel on the redesigned Roles screen

Type: AFK
Parent: PRD `staff-work-on-results` (built as `permissions-view-edit` slice 03b)
Triage: blocked by slice 02 and `permissions-view-edit` slice 03a (the Roles redesign shell)
Status: done 2026-12-21 (built, reviewer passed)
User stories covered: 1–4, 7, 9

## What to build

The Staff work part of the Roles redesign, exactly as `../../PRD-permissions-view-edit/design-roles.md` specifies (layout, copy, states, phone). In short:

- `app/[lang]/settings/users/page.tsx` computes `canSeeStaffWork` and, only when true, loads `staffWorkSummary` for the default range server-side and passes it as a prop (`null` otherwise; the data never reaches a browser without the key).
- The panel renders the summary (StatTiles, per-profile table grouped by login, "Nobody chosen" rows), a `DateRangePicker`, a profile drill-in listing its Results (customer name bold, email muted, kinds, bucket, when, link to `/settings/results/<id>`), "Load more", empty states, and the "before <date>, only who did the customisation is known" note. Range changes and drill-ins call the slice 02 server actions from event handlers (no new `useEffect`; `useKeyedLoad` if a keyed load is needed).
- Phone: MobileList rows, as the design says.

## Acceptance criteria

- [ ] Render test: with `canSeeStaffWork={false}` the Staff work entry point and panel are absent and no summary prop is passed; with `true` the profiles and counts render from a fixture.
- [ ] Server page test (mock `requireAdminPage`/context as `customers/[id]/__tests__/customer-page-people.test.tsx` does): `staffWorkSummary` is not called for a custom role without `users-staff-work`.
- [ ] Interaction test: changing the range and opening a profile call the server actions with the right arguments; "Load more" appends.
- [ ] A preview fixture with a custom role holding `users` + `users-roles` + `results` but not `users-staff-work` (new `fixtures/*.mjs` under the preview skill), and RPC/table stand-ins for the audit rows.
- [ ] Preview screenshots, desktop and phone: Owner (panel with sample data), `--scenario shared-login` (Nobody chosen row), and the custom role (no panel). Sent to the owner, saying the data is sample data.
- [ ] `.claude/skills/preview/map.test.ts` and `settings-mobile.check.ts` still pass (update the map only if the design adds a Users tab, which it should not).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test app/[lang]/settings/users`, `pnpm checks <changed files>` pass.

## Blocked by

- Slice 02.
- `permissions-view-edit` slice 03a.
