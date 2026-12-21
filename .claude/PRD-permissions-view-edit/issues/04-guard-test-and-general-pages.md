# Slice 04 — Write-guard test + General, Users, Appointments, Analytics, read-only pages

Type: AFK
Parent: PRD `permissions-view-edit`
Triage: blocked by 02 applied in production
Status: done 2026-12-21 (built, reviewer passed; guard test hardened in round 2)
User stories covered: 6, 7, 11

## What to build

1. **`lib/auth/__tests__/page-write-guard.test.ts`.** Generalise `customers-write-guard.test.ts` (keep it, or fold Customers in as the first row):
   - It holds a table of page → folders → Edit key.
   - For every exported `POST`/`PUT`/`PATCH`/`DELETE` and every `"use server"` export in those folders, the guard must name a key whose `requires` closure includes the page's Edit key.
   - A tab's folders map to the tab's Edit key.
2. **Pages in this slice** (the rule in `issues/README.md` applies to each):

   | Page | Writes move to | Notes |
   |---|---|---|
   | General (`/settings/general`) | `api-configs-edit` | `/api/settings/api-configs`, `claude-key`, `ai-writing` PUT. The Review SLA section is slice 09. |
   | Users & permissions | `users-edit`; Roles tab → `users-roles-edit` | `/api/admin/users*`, `/api/staff` POST, `/api/staff/[id]`, Telegram links → `users-edit`; `/api/admin/roles*` → `users-roles-edit`; their GETs → `users-roles`. The Roles tab is already hidden without `users-roles` (slice 03a, tab registry). The Staff work server actions stay on `users-staff-work` (PRD `staff-work-on-results` slice 02). |
   | Appointments | `appointments-edit` | `/api/settings/appointments` PUT, locations, readjustments |
   | Analytics | `analytics-edit` | `seo-actions.ts`, `actions.ts`, `drop-off-actions.ts`, `unsubscribe-reasons-actions.ts` writes. Pure reads in those files stay on `analytics`. |
   | Audit log, Docs, Showroom | none | The test asserts they have no write paths. |

   **Role grants on the Members and Telegram tabs:** moved into slice 03a (2026-12-21, its review). Without `users-roles` the page and `GET /api/admin/users` send a slim role list (names and server-computed answers, no `permissions`). Keep that when moving the route's guard. `GET /api/admin/roles` and `/api/admin/roles/[id]` still return every role's `permissions` to any `users` holder (reviewer, 2026-12-21): move the GETs to `users-roles` and the writes, whose responses carry full rows, to `users-roles-edit`, with a route test that a `users`-only caller gets 403 on the GET.

3. **Subset rule check.** A role editor with `users-roles-edit` but not `orders-edit` cannot tick Orders Edit for another role. Covered by `role-policy.ts` unchanged; add one test.

## Acceptance criteria

- [ ] `page-write-guard.test.ts` shown failing on this slice's pages before the move (it lists each write path still on the View key) and passing after.
- [ ] One route-gate test per page: View-only gets 403 on a write, Edit is served.
- [ ] Read-only render tests: with `canEdit={false}`, General and Appointments have no Save in the DOM; the Roles screen without `users-roles-edit` renders its ticks disabled and no Save.
- [ ] Preview screenshots as a View-only role (`--as` a fixture user with View only), desktop and phone.
- [ ] Lint baseline does not grow.

## Notes from the build (2026-12-21)

- Customers folded into `page-write-guard.test.ts` as its first row; `customers-write-guard.test.ts` removed.
- Writes the table didn't list also moved: chat-ai PUT (General), social-inbox Meta and TikTok connect and the TikTok callback, Telegram operator preview (Users → `users-edit`), readjustments POST (Appointments). `actions.ts`, `drop-off-actions.ts` and `unsubscribe-reasons-actions.ts` hold only reads and stay on `analytics`. No Showroom row: that key was retired (`20261202100000`).
- **Open (reviewer):** the guard test counts a guard call, not an enforced one: `requireAdmin` returns a 403 the route must return, and a dropped result or a guard after the write would pass. Every route in this slice does return it. Worth a check before slice 08.
- **Open:** a refused write still answers `{ error: "Forbidden" }`. The PRD's read-only section wants "You don't have permission to change this". Read-only pages hide their write controls, so this is a fallback; change the shared guard's message once, after slice 08, so every page moves together.

## Blocked by

- Slice 02 applied in production. Otherwise roles without the Edit key would lose writes they have today.
