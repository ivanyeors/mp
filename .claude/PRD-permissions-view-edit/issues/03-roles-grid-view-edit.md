# Slice 03 — Roles screen redesign (03a access, 03b Staff work)

Type: AFK
Parent: PRD `permissions-view-edit`
Triage: blocked by 01. Replaced 2026-12-21 (owner): "we need to integrate this design decision into 'roles' tab, should not be a new tab but the uxui and layout should be redesigned in the roles page."
Status: 03a done 2026-12-21 (built, reviewer passed); 03b todo
User stories covered: 1–4, 10; PRD `staff-work-on-results` stories 1–4, 7, 9

The original slice changed only the grid. The owner wants the whole Roles tab redesigned to hold role access (View / Edit, tab rows, "what this unlocks") and the Staff work view. The layout, copy, states and phone layout are in `../design-roles.md`; build that. It ships in two parts.

## 03a — Access (this file)

- The Roles tab per `../design-roles.md`: role list, a role's access rendered from `permissionRows()` (slice 01) with View | Edit ticks, indented tab rows, edit-only and view-only rows, the `unlocks` line, the cascade toasts (`togglePermission`, unchanged), the subset rule's disabled ticks and reasons, per-role Save / Discard, create / rename / describe / delete a role, the compare view if the design keeps one, and the phone layout.
- Header copy: "View opens a page. Edit lets them change it. New pages are off for custom roles until you turn them on." Until slices 04–08 have all landed, add: "Edit takes effect page by page."
- **Users page adopts the tab registry.** `app/[lang]/settings/users/page.tsx` uses `resolveTab("users", …)` (replacing `parseUsersTab`), loads each tab's data only when the tab is visible (`listRoles()` only with `users-roles`), and passes the visible tabs to `users-client.tsx`, which renders its tab strip from them. A custom role with `users` but not `users-roles` sees no Roles tab and `?tab=roles` lands on Members. (Writes on `/api/admin/roles*` move to `users-roles-edit` in slice 04.)
- **Slim role list without `users-roles`** (added 2026-12-21, its review). Members, Staff profiles and Telegram still need the roles. Without `users-roles`, the page and `GET /api/admin/users` (still on `users`) send each role as id, key, name, `grants_all`, and the server's answers (may assign it, may change a Member holding it, Telegram actions allowed); no `permissions` or description. One builder, `lib/auth/role-summary.ts`, serves both; the client decides from those answers and refetches them after a Roles-tab write. Refusal text names no pages for an actor without `users-roles`.
- Leaves a slot for the Staff work panel (03b) that renders nothing without `canSeeStaffWork`.

## 03b — Staff work

Built as PRD `staff-work-on-results` slice 03 (`../../PRD-staff-work-on-results/issues/03-staff-work-panel.md`), after 03a and that PRD's slice 02.

## Acceptance criteria (03a)

- [ ] Render tests built from `permissionRows()`: each role shows View and Edit ticks on rows with an Edit key, one tick on view-only rows, edit-only rows indented with only Edit; Owner and Admin locked with every tick on.
- [ ] Interaction tests: ticking Edit ticks View with the note; unticking View unticks Edit and the page's tab rows with the note; a tick for a key the actor lacks is disabled with "Your role doesn't have this page."; Save sends the full set to `PATCH /api/admin/roles/:id`; Discard restores.
- [ ] Users page tests: a custom role with `users` and not `users-roles` gets no Roles tab, `?tab=roles` resolves to Members, and no role's `permissions` reach its props or `GET /api/admin/users`; Owner gets every tab. (Amended 2026-12-21: `listRoles` now runs for the slim list.)
- [ ] Existing users tests, `.claude/skills/preview/map.test.ts` and `components/settings/settings-mobile.check.ts` pass (update the preview map only for what the design changes).
- [ ] Preview screenshots of the Roles tab, desktop and phone, as Owner and as a custom role that can edit roles but lacks some pages; sent to the owner, saying the data is sample data.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test app/[lang]/settings/users lib/auth`, `pnpm checks <changed files>` pass; the lint baseline does not grow.

## Blocked by

- Slice 01.
