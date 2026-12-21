# A page's in-page tabs are declared once; a tab with a key is hidden, refused and not loaded without it

Status: Accepted (owner, 2026-12-21, PRD `staff-work-on-results` decision 3: "build the full View/Edit
PRD now, with an in-page tab registry so a tab row hides its tab, refuses its URL and never loads its
data without its key"). Amends [ADR 0055](0055-view-and-edit-keys-per-page.md) (its tab-row section).

## Context

ADR 0055 gave a tab that is a different job its own keys, `<page>-<tab>` and `<page>-<tab>-edit`,
but said nothing about how a page or the Roles screen learns which key is which tab. The research
for PRD `staff-work-on-results` (`research/permissions.md` §1.5, §2, §6) found:

- About 13 Admin Panel pages have in-page tabs, chosen five different ways: a typed parse function
  in a `tabs.ts`, an inline array on the server page, `?view=`, a client-side URL parse, or a
  `defaultValue` with no URL. Tab ids live in eight or more places and share nothing with keys.
- No in-page tab is hidden by a permission. Users & permissions loads every tab's data up front,
  so hiding a trigger would not protect anything.
- `categories` guards the Categories writes while the tab shows to every `products` holder: a key
  that exists and is enforced nowhere a Member sees.
- The Roles screen would have to guess a tab key's page from `requires`, which is ambiguous for a
  key that requires two (`customer-import`).

## Decision

- **One registry.** `lib/auth/page-tabs.ts` lists, per page, its tabs in order:
  `{ id, label, key?, editKey? }`. `id` is the `?tab=` value. A tab without `key` follows its page's
  View; a tab without `editKey` follows its page's Edit (a tab with `key` and no `editKey` has
  nothing to change).
- **Only pages with a tab row are listed**: Users & permissions (Roles), Shipping (Couriers), Email
  campaigns (Send) and Products (Categories). A page is added when a slice gives one of its tabs a
  key. The catalog stays the only list of keys; the registry only says which tab each one is.
- **A tab with a `key`, without it:**
  - is not rendered (`visibleTabs`);
  - its `?tab=` lands on the first tab the Member can see (`resolveTab`), never an error;
  - its data is never loaded on the server, and its routes and actions refuse with the tab's key
    through the existing guards (`requireAdmin`, `requireAdminPage`), so the guard tests see them.
- **A tab with an `editKey`, without it,** is read-only (`canEditTab`), and its writes require it.
- **The Roles screen reads the same registry** (from PRD `permissions-view-edit` slice 03a).
  `permissionRows()` turns the catalog and the registry into rows: a page row with View and Edit
  ticks (`-edit` keys are a tick, never a row), its tab rows indented under it with the registry's
  label, Edit-only rows (Refund money, Send, Categories, Customer import) and View-only rows
  (Documentation, Audit log, Staff work on Results) with one tick.
- **`permissionRows()` is the Roles screen's row model** (coordinator for the owner, 2026-12-21).
  The Roles screen renders it from slice 03a; there is no second row model and no `under` /
  `editOf` catalog fields. Rows come in tree order with `depth` (0 to 2) and `parent`, so the
  screen renders them as they are. A key's page comes from the registry, the `-edit` naming rule,
  or its first `requires`; a key whose first `requires` is a tab row sits at depth 2 under that row
  (Staff work under Roles, as the approved Roles design draws it).
- **The module is pure**, with no server imports, so server pages and client components share it.

## Consequences

- A tab row's tab disappears for a role without its key, and its data stays on the server.
  Users moves onto `resolveTab` in PRD `permissions-view-edit` slice 03a (`listRoles()` loads only
  with `users-roles`); Couriers and Send follow in slices 05 and 07.
- Until slice 03a the Roles screen does not read `permissionRows()`: it lists the catalog flat
  within each group, shows each key's label but not its `unlocks` line, and does not indent tab rows.
- `lib/auth/__tests__/page-tabs.test.ts` fails if a registry key is not a catalog tab key whose
  `requires` reach its page, or if a catalog tab key of a listed page is missing from the registry.
  Staff work (`users-staff-work`) is the one named exception: it is a panel inside Roles, not a tab.
- Customers › Import stays two sub-routes, each guarded with `requireAdminPage("customer-import")`.
  Customers joins the registry when one of its in-page tabs gets a key.
- Pages without a keyed tab keep their own tab parsing until they get one.

## Rejected

- **Tab metadata on the catalog entry** (`tab: { of, id }`). One file, but tabs without a key stay
  hand-rolled in each page, so ids are still duplicated and labels split between two places.
- **Each page hides its own tab.** That is how the eight-places problem started, and no test ties a
  key to where it is enforced.
- **A client-side permissions hook.** Hiding is not protection, and the tab's data would already
  be in the page.
