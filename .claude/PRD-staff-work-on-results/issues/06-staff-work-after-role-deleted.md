# Slice 06 — Staff work forgets a role that was deleted

Type: AFK
Parent: PRD `staff-work-on-results` (slice 03 review)
Triage: ready
Status: done 2026-12-21 (built, reviewer passed)
User stories covered: 1, 2

## What to build

- Found in the slice 03 review: Admin B deletes the role Admin A is viewing in Staff work. A reloads the directory from Members and comes back to Roles. The scope reads "All roles", but the header and summary still show the deleted role's numbers until A picks a scope (`app/[lang]/settings/users/roles-tab.tsx` around lines 86–87, `staff-work-panel.tsx` around lines 84 and 131).
- When the role in view is no longer in the directory, Staff work falls back to All roles and shows All roles' numbers: scope, header, summary and drill agree. No new `useEffect`.

## Acceptance criteria

- [ ] Render test, failing on the old code: the role in view drops out of the roles the tab receives; the scope, header and summary then show All roles, and the loader is asked for All roles.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` on the touched folders, `pnpm checks <changed files>` pass; the lint baseline does not grow.
