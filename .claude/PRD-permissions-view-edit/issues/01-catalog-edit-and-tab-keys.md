# Slice 01 — Glossary, ADR 0055 accepted, catalog Edit and tab keys (no behaviour change)

Type: AFK
Parent: PRD `permissions-view-edit`
Triage: ready (owner decisions, 2026-11-22)
Status: built on `prd/permissions-view-edit/01-catalog-keys` (2026-12-21), awaiting review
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

### Catalog drift found (item 6, 2026-12-21)

Re-read `lib/auth/permissions.ts` before building. On 2026-12-21 it held 37 keys, not the PRD's 36:
29 Admin Panel pages with an href, 4 href-less Admin Panel keys (`customers-edit`, `customer-fittings`,
`customer-import`, `categories`) and 4 Telegram keys.

| Since 2026-11-22 | Write paths in its folders | Done |
|---|---|---|
| Showroom (`showroom`) | key retired (`20261202100000_retire_showroom_and_shopify_link_keys.sql`) | skipped |
| Shopify link (`shopify-link`) | key retired (same migration) | skipped |
| Agents (`company`, `/settings/company/agents`) | `setCompanyDone` (upserts and deletes `company_done_items`), `refreshCompanyOutputs` (clears the reports cache), both `assertAdmin("company")` in `company/agents/actions.ts` | `company-edit`, "Agents: make changes" |
| Assets (`company-assets`, `/settings/company/assets`) | `addAsset`, `renameAsset`, `removeAsset`, all `assertAdmin("company-assets")` in `company/assets/actions.ts` | `company-assets-edit`, "Assets: make changes" |
| `customer-fittings` | already an edit-level row under Customers (requires `customers-edit`) | left as it is |

Re-checked: Documentation and Audit log have no route or action under their folders (only `page.tsx`
files calling `requireAdminPage`), so they stay View only.

Owner confirmed (2026-12-21, through the coordinator): Agents and Assets each get an Edit key like
every other page with writes (`company-edit`, `company-assets-edit`: no href, requires the page,
"<Page>: make changes", an `unlocks` line), with no guard change in this slice; Showroom (retired
key) leaves the view-only list; Audit log and Docs stay View only.

After this slice the catalog holds 71 keys: 29 pages, 38 href-less Admin Panel keys and 4 Telegram
keys. The 34 new keys are 26 page Edit keys, 5 tab-row keys (`users-roles`, `users-roles-edit`,
`shipping-couriers`, `shipping-couriers-edit`, `campaigns-send`), 2 Refund money keys and
`users-staff-work`.

### Built differently from the text above (2026-12-21)

- **`requires` names the page first** on the keys below a page's Edit or a tab:
  `users-roles-edit` requires `["users", "users-roles"]`, `shipping-couriers-edit`
  `["shipping", "shipping-couriers"]`, `campaigns-send` `["campaigns", "campaigns-edit"]`,
  `orders-refund` `["orders", "orders-edit"]`, `returns-refund` `["returns", "returns-edit"]`. The
  closure is the same as the PRD's, and the existing test "a key without a page is a tab reached
  through one that has" (which reads direct `requires`) passes unchanged, as `customer-import`
  already does. `users-staff-work` is exactly `["users-roles", "results"]`, as item 7 says.
- **Labels.** Page Edit keys are "<Page>: make changes"; the Company pages use their sidebar names
  ("Agents: make changes", "Assets: make changes"). Tab keys follow "Categories (Products tab)",
  because catalog labels also appear in the Roles toasts, the Audit log's role diff and the denied
  banner: "Roles (Users & permissions tab)", "Roles: make changes (Users & permissions tab)",
  "Couriers (Shipping tab)", "Couriers: make changes (Shipping tab)", "Send (Email campaigns tab)".
  The Roles screen's indented rows take the registry's label instead ("Roles", "Couriers", "Send").
- **Refund money labels** (round 2, coordinator, 2026-12-21): the catalog labels are "Refund money
  (Orders page)" and "Refund money (Returns page)", so toasts, the denied banner and the Audit log's
  role diff say which page. `permissionRows()` keeps the short indented label "Refund money".
- `unlocks` is required on every catalog entry, Telegram actions included.
- `PAGE_TABS` lists only pages with a tab row (a partial record). Shipping's entry is
  `methods` and `couriers`; Couriers is a sub-route today, so slice 05 decides how its card and
  route read the registry (`TabDef` has no href, as specified).
- `permissionRows()` rows also carry `group`. Telegram actions are depth-0 single-tick rows
  (`viewOnly`) of group Telegram. Indented rows outside the registry drop the "(… page)" suffix
  ("Customer import", "Customers: fittings, pillow and Mbolster on record").
- The `admin_roles` seed test now checks the SQL seed plus a modelled day-one grant against
  `ROLE_PERMISSIONS`; slice 02 replaces that model with its migration's SQL.

### Decided: `design-roles.md` asked slice 01 for more than this issue does (2026-12-21)

`../design-roles.md` (Row model and §9) landed on the base branch while this slice was being built.
It says slice 01 also adds catalog fields `under` (the row a key is indented under) and `editOf`
(whose Edit cell a `-edit` key is), and turns catalog labels into full paths ("Users & permissions ›
Roles", "Orders › Refund money"), with slice 03a's own row model (`lib/auth/access-rows.ts`,
depth 0–2, Staff work at depth 2 under Roles). This issue instead says to leave `customers-edit`,
`customer-import` and `categories` as they are, labels both refund keys "Refund money", and asks
for `permissionRows()` (depth 0–1, Staff work at depth 1) built from the tab registry. Built as this
issue says. The coordinator decided (2026-12-21) that the issue wins: no `under` / `editOf` catalog
fields, no full-path labels beyond the refund labels above, and `permissionRows()` is the row model.
Slice 03a renders it (no separate `access-rows.ts`) and places Staff work at depth 2 under Roles
from its first requirement (`users-roles`). The reasoning at the time:
- `under` / `editOf`: the registry plus `pageOf()` and the `-edit` naming rule (both pinned by tests)
  already answer both without a second source; 03a can read `permissionRows()` or derive depth 2
  for Staff work (its first `requires` is the Roles tab row).
- Full-path labels: they would fix the "Refund money" ambiguity in the Audit log's role diff, but
  change the labels this issue says to keep and the tests that pin them.

### Inventory and Configure require Media (owner, 2026-12-21)

Inventory (items and families) and Configure › Product Visualize mount the image picker, which
reads Media, so `inventory` and `configure` now require `media`, like Products and Page Builder.
The "pages that pick images require Media" test lists both (and Email campaigns). The seed role
`staff` (fulfilment) gains `media` (View only, never `media-edit`), because it holds both pages.
- Not done here: their Edit keys requiring `media-edit`. Doing it for two of the seven image pages
  would be half of slice 08's rule, and it would give `media-edit` (upload, change and delete in the
  whole library) to every role holding `inventory-edit`. Slice 08 decides it for all image pages
  with its catalog test.
- For slice 02: a stored role is only closed over `requires` when it is saved, so the migration
  should also add `media` to every custom role holding `inventory` or `configure` (re-read the live
  roles); the `admin_roles` seed test here already models that.

## Acceptance criteria

- [x] `permissions.test.ts`: every Admin Panel key has a non-empty `unlocks`.
- [x] `permissions.test.ts`: every `-edit` key requires its page, and its page has an href.
- [x] Every page listed in the PRD with "none" in the Edit column has no `-edit` key, and every other page has one.
- [x] The existing "a key without a page is a tab reached through one that has" test still passes, with the new keys included.
- [x] `permission-matrix.test.ts`, three cases:
  - Ticking `orders-edit` on a role without `orders` adds `orders`, with the note.
  - Unticking `orders` removes `orders-edit`, with the note.
  - Unticking `users` removes `users-roles` and `users-roles-edit`.
  - Ticking `orders-refund` adds `orders-edit` and `orders`. Unticking `orders-edit` removes `orders-refund`.
- [x] Test: `permissionsForRoleRow({ grants_all: true })` contains every new key.
- [x] `permissions.test.ts`: `users-staff-work` is in the privileged list, requires `users-roles` and `results`, and has no `-edit`.
- [x] `lib/auth/__tests__/page-tabs.test.ts`: every registry `key`/`editKey` is a catalog key with no href whose `requires` closure includes the page; every catalog tab key that names a tab of a page with a registry entry appears in it; `resolveTab` falls back for an unknown id and for a tab the permissions lack; `visibleTabs` for `grants_all` is every tab.
- [x] `permissionRows()` tests: every `-edit` key is the Edit tick of its page's row, never a row; tab keys are indented under their page; Refund money appears under Orders and Returns as edit-only; Audit log and Docs are view-only; `users-staff-work` is a View-only row under Users & permissions.
- [x] Lint, typecheck and unit tests pass.

## Blocked by

None. Owner decisions answered 2026-11-22.
