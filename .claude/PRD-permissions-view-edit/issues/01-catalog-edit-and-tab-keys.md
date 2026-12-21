# Slice 01 — Glossary, ADR 0055 accepted, catalog Edit and tab keys (no behaviour change)

Type: AFK
Parent: PRD `permissions-view-edit`
Triage: ready (owner decisions, 2026-11-22)
Status: todo
User stories covered: 2, 4, 11

## What to build

1. **Glossary.** Add **View**, **Edit**, **Tab row** and **Read-only mode** to `CONTEXT.md`, and amend **Permission** (PRD "Domain language"). Mark ADR 0055 Accepted with the owner's answers.
2. **Catalog** (`lib/auth/permissions.ts`):
   - Add `<page>-edit` for every page in the PRD table that has an Edit key, with no href, `requires: [<page>]`, and the label "<Page>: make changes".
   - Add the tab rows the owner confirmed: `users-roles`, `users-roles-edit`, `shipping-couriers`, `shipping-couriers-edit` and `campaigns-send` (edit-only, requires `campaigns-edit`).
   - Add the Refund money rows: `orders-refund` (requires `orders-edit`) and `returns-refund` (requires `returns-edit`), both labelled "Refund money".
   - Leave `customers-edit`, `customer-import` and `categories` as they are.
3. **`unlocks` field.** Each Admin Panel entry gets one plain line saying what it unlocks. The Roles grid reads it in slice 03.
4. **Seed matrix.** `ROLE_PERMISSIONS` (seed and tests only) gives every legacy role that holds a page its Edit and tab keys too.
5. **No guard changes.** No route or action names a new key yet, so nobody's access changes.

### Amendment, 2026-12-21 (owner, PRD `staff-work-on-results`)

6. **Catalog drift since 2026-11-22.** Re-read `lib/auth/permissions.ts` before building. Keys added since (`company`, `company-assets`, `customer-fittings`) get the same treatment: an Edit key if their folders hold a write path, none if they don't; `customer-fittings` stays as it is (it is already an edit-level row under Customers). Pages the PRD names that no longer exist (Showroom, Shopify link) are skipped. Record what you found in this issue.
7. **Staff work key.** Add `users-staff-work`: no href, `requires: ["users-roles", "results"]`, label "Staff work on Results", unlocks "See which Staff profile measured, built, took payment for or changed each Result". It is View only (no `-edit`). It is not in any seed role (`ROLE_PERMISSIONS`), and `permissions.test.ts` adds it to the "privileged" list (Owner and Admin only).
8. **In-page tab registry** (owner decision 3, 2026-12-21; ADR 0073, written in this slice). `lib/auth/page-tabs.ts`:
   - `PAGE_TABS: Record<PagePermission, TabDef[]>` with `TabDef = { id: string; label: string; key?: Permission; editKey?: Permission }`. A tab without `key` follows its page. Entries for every page with a tab row: Users (members, profiles, roles → `users-roles`/`users-roles-edit`, telegram), Shipping › Couriers (`shipping-couriers`/`shipping-couriers-edit`), Campaigns editor › Send (`editKey: campaigns-send`), Products › Categories (`editKey: categories`). Other pages are added when a slice gives one of their tabs a key.
   - `visibleTabs(page, permissions)`, and `resolveTab(page, requested, permissions)`: the requested tab if visible, else the first visible tab. `canEditTab(page, tab, permissions)`.
   - Row model for the Roles screen: `permissionRows()` — a pure function from the catalog + registry to rows `{ key, label, unlocks, depth, view?: Permission, edit?: Permission, editOnly, viewOnly }`, where `-edit` keys become the Edit tick of their page's row and tab keys are indented under their page. Slice 03a renders it. (`users-staff-work` is a depth-1 View-only row under Users & permissions › Roles.)
   - No page calls `resolveTab` yet; slice 03a adopts it on Users, slices 04–08 on their pages.
   - ADR `docs/adr/0073-in-page-tabs-are-declared-once.md`: a page's tabs are declared once in the registry; a tab with a key is hidden, its `?tab=` refused (falls back to the first visible tab) and its data never loaded without the key; the Roles screen reads the same registry. Amends ADR 0055's tab-row section.

## Acceptance criteria

- [ ] `permissions.test.ts`: every Admin Panel key has a non-empty `unlocks`.
- [ ] `permissions.test.ts`: every `-edit` key requires its page, and its page has an href.
- [ ] Every page listed in the PRD with "none" in the Edit column has no `-edit` key, and every other page has one.
- [ ] The existing "a key without a page is a tab reached through one that has" test still passes, with the new keys included.
- [ ] `permission-matrix.test.ts`, three cases:
  - Ticking `orders-edit` on a role without `orders` adds `orders`, with the note.
  - Unticking `orders` removes `orders-edit`, with the note.
  - Unticking `users` removes `users-roles` and `users-roles-edit`.
  - Ticking `orders-refund` adds `orders-edit` and `orders`. Unticking `orders-edit` removes `orders-refund`.
- [ ] Test: `permissionsForRoleRow({ grants_all: true })` contains every new key.
- [ ] `permissions.test.ts`: `users-staff-work` is in the privileged list, requires `users-roles` and `results`, and has no `-edit`.
- [ ] `lib/auth/__tests__/page-tabs.test.ts`: every registry `key`/`editKey` is a catalog key with no href whose `requires` closure includes the page; every catalog tab key that names a tab of a page with a registry entry appears in it; `resolveTab` falls back for an unknown id and for a tab the permissions lack; `visibleTabs` for `grants_all` is every tab.
- [ ] `permissionRows()` tests: every `-edit` key is the Edit tick of its page's row, never a row; tab keys are indented under their page; Refund money appears under Orders and Returns as edit-only; Audit log and Docs are view-only; `users-staff-work` is a View-only row under Users & permissions.
- [ ] Lint, typecheck and unit tests pass.

## Blocked by

None. Owner decisions answered 2026-11-22.
