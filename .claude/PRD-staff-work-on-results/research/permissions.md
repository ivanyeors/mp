# Research B — Admin Panel permissions, in-page tabs, and an Admin-only "staff work" tab

Repo: `/home/user/mp` at `fa056e7`. Read only. Baseline: `pnpm vitest run lib/auth/__tests__/permissions.test.ts permission-matrix.test.ts page-keys-by-route.test.ts` → 3 files, 88 tests pass.

---

## 1. How a page and its tabs are gated today

### 1.1 The model

| Piece | Where | What it does |
|---|---|---|
| Catalog | `lib/auth/permissions.ts:22-67` | 37 keys: 29 Admin Panel pages with an `href`, 4 href-less Admin Panel keys (`customers-edit` :29, `customer-fittings` :30, `customer-import` :31, `categories` :42), 4 Telegram keys :63-66. Each entry: `key, label, group, href?, surface, requires?` (`CatalogEntry` :13-20). (The pending PRD says "36 keys"; `customer-fittings` was added after it, PRD line 81.) |
| Requires closure | `applyRequires` `permissions.ts:117-126` | Ticking a key ticks everything it `requires`, transitively. |
| Role → keys | `permissionsForRoleRow` `permissions.ts:136-139` | `grants_all` → every catalog key (`ADMIN_PERMISSIONS` :75), else stored keys filtered by `isPermission` (unknown keys ignored). |
| SQL mirror | `admin_has_permission` `supabase/migrations/20261122150000_costings_only_read_item_prices.sql:14-29` | `r.grants_all or perm = any(r.permissions)` for an active Member; pinned by `settings-pages-guarded.test.ts:72-77`. |
| Request context | `getAdminContext` `lib/auth/admin.ts:74-136` | `AdminContext` (`:18-29`) carries `isOwner` (`role.key === "owner"`, :67), `grantsAll` (:68), `permissions` (:69). Memoised per request. |
| Check | `hasPermission(ctx, key)` `permissions.ts:141-143` | Set membership. Never role names. |
| Legacy seed matrix | `ROLE_PERMISSIONS` `permissions.ts:150-181` | Seeds/tests only; live roles are rows in `admin_roles`. |

### 1.2 Guards (real names)

All in `lib/auth/admin.ts`:

| Helper | Lines | Use | On failure |
|---|---|---|---|
| `requireAdminPage(permission, locale)` | 186-201 | Server page / layout | redirect to login, or to `/settings?denied=<key>` (:198) |
| `requireAdmin(permission)` | 138-145 | Route handler, returns `NextResponse \| null` | 401 / 403 JSON |
| `requireAnyAdmin(permissions[])` | 147-154 | Route shared by pages | 401 / 403 |
| `requireAdminContext(permission)` | 161-168 | Route, throws the response, returns ctx | 401 / 403 |
| `assertAdmin` / `assertAnyAdmin` | 170-184 | Server actions | throws `Error("Forbidden")` |
| `adminCanSeeCost()` | 156-159 | Cost redaction | boolean on `costings` |

`requireAdminPage` takes any `Permission`, not only href keys: `customers/import/page.tsx:17` and `customers/import-fittings/page.tsx:12` call `requireAdminPage("customer-import", …)`.

Every settings page must guard: `lib/auth/__tests__/settings-pages-guarded.test.ts:80-95` (calls `requireAdminPage`, or sits under a guarding `layout.tsx`, or is a pure redirect; two named exceptions :8-12). Costings and Configure guard by layout (`costings/layout.tsx:12`, `inventory/configure/layout.tsx:12`). Full list of page guards: 57 `requireAdminPage(` calls under `app/[lang]/settings` (grep).

### 1.3 Sidebar filter (client, cosmetic)

- Server layout sends the full key list to the client: `app/[lang]/settings/layout.tsx:9-20` (`permissions: [...ctx.permissions]`).
- `components/settings/settings-sidebar-nav.tsx:221-237`: `canOpen(href, permissions)` → `permissionForHref(href)` (`permissions.ts:99-109`, exact href or longest prefix) → `permissions.includes(key)`. `visibleItems` drops items/sub-items the caller can't open.
- On navigation it refetches `/api/admin/context` (`app/api/admin/context/route.ts:6-16`, returns `permissions`) and bounces with `?denied=` if the current page's key was lost (`settings-sidebar-nav.tsx:321-358`). Only href keys take part: a revoked tab key never triggers that bounce, because `permissionForHref` only knows hrefs.
- The denied banner labels any Admin Panel key, tab keys included: `deniedPageLabel` `permissions.ts:111-115`, `components/settings/access-denied-notice.tsx:10,28`.

### 1.4 API guards

Route files call one of the helpers with a literal key. Examples: Users/Roles APIs all use `requireAdminContext("users")` (`app/api/admin/roles/route.ts:17,31`, `roles/[id]/route.ts:21,46`, `admin/users/route.ts:16,31`, `staff/telegram-operators/*`); the staff list is shared, `requireAnyAdmin(["results", "users"])` (`app/api/staff/route.ts:15`). Categories writes use `requireAdmin("categories")` (`app/api/shop/categories/route.ts:33`, `[id]/route.ts:30,75`, `reorder/route.ts:19`, `app/[lang]/settings/categories/actions.ts:8`).

### 1.5 Are any in-page tabs gated by permission today?

**No in-page `<Tabs>` trigger is hidden by a permission anywhere.** The pattern for everything permission-dependent inside a page is: **the server page computes booleans with `hasPermission` and passes them as props** (ADR 0055 line 55: "Pages pass `canEdit` from the server … There is no client permissions hook"). Examples:

| Page | Server computes | Effect |
|---|---|---|
| Customers `customers/page.tsx:63-96` | `canEdit = customers-edit`, `canEditOnlineResult`, `importHref`/`importFittingsHref` only with `customer-import` (:74-83), `retentionHref` with `analytics`, `canEmail` with `campaigns` | **Import** is a dropdown (`customers-page-tabs.tsx:88-110`) linking to **sub-routes**, not a tab. The four real tabs (list/followups/reviews/settings, :113-119) are always shown and get `canEdit`. |
| Customer detail `customers/[id]/page.tsx:44,96-101` | `canSeeResults`, `canEdit`, `canFit`, `canImport`, `canCreateOrder`, `canLinkResults`, `viewer.grantsAll` | Results data is skipped without `results` (:51,64) but all four tabs still render (`customer-detail-client.tsx:708-729`). |
| Products `products/page.tsx:26-46` | `canSeeCost` only | **Categories tab is always visible** (`products-client.tsx:721-723,808-810`); `categories` only refuses the writes (403). |
| Analytics `analytics/page.tsx:16-24` | `canSeeCost`, `canSeeDocs`, `canSeeCustomers` | The Sales tab's **label** changes without `costings` (`analytics/tabs.ts:25-28`), and cost is nulled; no tab hidden. |
| Results `results/page.tsx:19-42` | `canOpenCustomers`, `canLinkCustomers`, `canNamePillows`, `canMarkPaid`; staff login emails stripped unless `users` (:32, `withoutLoginEmails` `lib/staff/admin.ts:53`) | Status tabs not gated. |
| Users `users/page.tsx:20-43` | Sends `actor {memberId, isOwner, grantsAll, permissions[]}` to the client | Roles grid/Telegram tab compute ticks client-side from it; all four tabs always visible; all four datasets loaded server-side up front (:23-28). |
| Campaign editor `campaign-editor.tsx:358,1545` | — | Results tab hidden until the campaign is **locked** (state, not permission). |

The only tab-level key that gates a URL is `customer-import`, and it does so because Import is two separate routes. Tab keys today are not tied to tab ids at all: `customer-import` ↔ a menu + sub-routes; `categories` ↔ write routes, tab still shown; `customer-fittings` ↔ capabilities (`canFit`, `canNamePillows`), not a tab.

---

## 2. Inventory of in-page tabs (`app/[lang]/settings/**`)

"Mechanism" = how the active tab is chosen. "Gated" = hidden or refused by permission.

| Page (page key) | Tabs | Mechanism | Gated? |
|---|---|---|---|
| Users & permissions (`users`) | Members, Staff profiles, Roles, Telegram | `?tab=` → `parseUsersTab` (`users/tabs.ts:1-7`) on server (`users/page.tsx:21,32`); client `selectTab` + `replaceState` (`users-client.tsx:135-141`); triggers hard-coded (:155-158) | No. All data loaded for every tab (`page.tsx:23-28`) |
| Customers (`customers`) | Customers, Follow-ups, Reviews, Settings | `?view=` → `parseCustomersView` (`customers/views.ts`) on server (`page.tsx:42`); `CustomersPageTabs` (`customers-page-tabs.tsx:56-73,113-119`) | No (writes via `canEdit`) |
| ↳ Import (`customer-import`) | Customers from Shopify, Fittings | **Sub-routes** `/customers/import`, `/customers/import-fittings` via dropdown | **Yes**: link omitted and route refuses (`page.tsx:74-83`; `import/page.tsx:17`; `import-fittings/page.tsx:12`) |
| Customer detail (`customers`) | Journey, Pillow and fittings, Orders, Reviews | `?tab=` → `parseCustomerTab` (`lib/crm/customer-tabs.ts:1-6`), `[id]/page.tsx:101` | No |
| Results (`results`) | To do, Waiting on customer, Done, Dropped, Archived (status buckets of one list) | `?tab=` → `parseQueueView` (`lib/results/queue-view.ts:18-25`; `QUEUE_TABS` `lib/results/queue-counts.ts:12`), parsed client-side (`results-client.tsx:296-299`) | No |
| Email campaigns (`campaigns`) | Editor: Write, Send, Results | client state (`campaign-editor.tsx:358`); `?tab=results` read on server (`campaigns/[id]/page.tsx:61`); Funnel is a sidebar sub-route | Results tab by state (`locked`, :1545) |
| Products (`products`) | Products, In the shop, Categories | `?tab=` inline on server (`products/page.tsx:44`); client state, no URL sync (`products-client.tsx:195-199,719`) | No (Categories writes need `categories`) |
| Configure (`configure`) | Products, Product Visualize, Dimensions, Soft body | `?tab=` inline `TABS` (`inventory/configure/page.tsx:6,18`); `<Tabs defaultValue>` (`configure-client.tsx:112-117`) | No |
| ↳ Configure card | Product, Filling config (drawer) | client state (`configure/[card]/page.tsx:871-876,1150-1155`) | No |
| Shipping (`shipping`) | Methods page: one tab per studio location | client (`shipping-client.tsx:552`) | No |
| ↳ Couriers sub-route (`shipping`) | Connection, Addresses, Boxes, Rules, Tracking, Webhook | `?tab=` (`shipping/couriers/page.tsx:34-35`), `TABS` array (`easyship-client.tsx:71,81,184-191`) | No (page guards `shipping`, :18) |
| Media (`media`) | Library, Duplicates, Landing images | `?tab=` → `parseMediaTab` (`media/tabs.ts:1-7`; `media/page.tsx:23`; `media-page.tsx:45-49,84-89`) | No |
| Analytics (`analytics`) | Sales & margin, Stock & builds, Customers, Retention, Traffic & search, AI chat | `?tab=` → `parseAnalyticsTab` (`analytics/tabs.ts:1,30-33`; `page.tsx:20`) | Label/data only (`costings`) |
| ↳ inner | Products/Parts, Revenue/Units (`SalesTab.tsx:228-278`); Visit that paid/First visit (`GoogleAdsView.tsx:178-179`) | client | No |
| Partners (`partners`) | Partners, Work With Us, Agreement | `defaultValue`, no URL (`partners-client.tsx:463-467`) | No |
| FAQ (`faq`) | Global FAQ, Page FAQs (+ locale tabs) | `defaultValue`, no URL (`faq-client.tsx:501-505,530-534`) | No |
| Forms (`forms`) | locale tabs only | client | No |
| Appointments (`appointments`) | calendar view switcher (`role="tablist"`) | client (`components/settings/appointments-calendar.tsx:854-864`) | No |
| Costings (`costings`) | Costings, Service fees | **sub-routes** (sidebar sub-item `settings-sidebar-nav.tsx:163`), both under `costings/layout.tsx:12` | No (same key) |
| Docs (`docs`) | google-ads, meta-testers, points, staff-orders | **sub-routes**, each `requireAdminPage("docs")` | No (same key) |
| Page Builder | landing / slide-in | `?page=` (`page-builder/page.tsx:18`) | No |
| Audit log | entity chips | `?entity=` (`audit-log/page.tsx:43-57`) | No |
| Orders, Returns, Company Agents | filters only (`?status`, `?attention`, `?custom`; `?agent`, `?file`, `?spend`) | — | No |
| General, Inventory, Discounts, Blogs, Email templates, Rules Engine, Partner applications/commissions, Assets | no tabs | — | — |

**Headline.** About 13 pages have real in-page tabs, chosen five different ways: a typed parse function in a `tabs.ts` (Users, Media, Analytics, Customer detail), an inline array or ternary on the server page (Products, Configure, Couriers, Campaign editor), `?view=` (Customers), a client-side URL parse (Results), or `defaultValue` with no URL (Partners, FAQ). Tab ids live in at least eight places and share nothing with permission keys. **No in-page tab is hidden by permission today.** The only tab-level key that hides UI and refuses a URL (`customer-import`) works because its "tab" is a separate route.

---

## 3. "Admin only" today

- **The rule.** Code checks Permissions, never role names (`CONTEXT.md:338-340` Role, `:342-344` Permission). Owner and Admin are built-in `grants_all` roles that hold every key, including future ones; custom roles get a new key only when someone ticks it (ADR 0023 `docs/adr/0023-rbac-roles-are-data-permissions-are-code.md:24-26`; `CONTEXT.md:339`).
- **How a new key reaches roles.**
  - `grants_all` (Owner, Admin): automatically, because `permissionsForRoleRow` returns `ADMIN_PERMISSIONS` (`permissions.ts:136-139`); SQL agrees (`… or r.grants_all`, migration `20261122150000:27`); the grid shows them ticked and locked (`roles-tab.tsx:42-43,75`). No migration needed.
  - Custom roles: never, until ticked on the Roles grid. Stored keys are normalized and closed over `requires` (`normalizeRolePermissions` `lib/auth/role-policy.ts:93-100`).
  - **Subset rule**: a non-`grants_all` actor can only create, edit or assign roles whose keys they hold (`beyondActor`/`subsetRefusal` `role-policy.ts:41-52`; `canAssignRole` :54, `canCreateRole` :102, `canEditRole` :106-113). The grid disables those ticks: "Your role doesn't have this page." (`roles-tab.tsx:78-80`). So someone with `users` but not a new key can't hand it out.
  - Bootstrap allowlisted emails are provisioned as Owner (`admin.ts:118-133`).
- **Precedent for an "Owner/Admin by default" key**: `customer-import`. It's in no seeded custom role, and a test pins it: "is held by Owner and Admin only" (`app/[lang]/settings/customers/import/__tests__/page-gate.test.tsx:64-69`). `permissions.test.ts:75-91` pins a "privileged" list (`users`, `audit-log`, `api-configs`, `company`, `company-assets`, Telegram keys) as held only by owner/admin in the seed matrix.
- **Precedent for a hard-wired `grants_all` check (not a key)**: `canDeleteNote` (`lib/crm/note-rules.ts:22-27`): `viewer.grantsAll || note.authorUserId === viewer.userId`, used by `app/api/shop/customers/[id]/notes/[noteId]/route.ts:37` and `customer-journey.tsx:314`. Other `grantsAll` uses are all meta-rules about granting (role-policy, `lib/auth/login-guard.ts:18-26`, `lib/telegram/link-admin.ts:65,92,209`, `lib/staff/admin.ts:231`). `isOwner` only gates "only an Owner grants/changes Owner" (`role-policy.ts:54-75`, `login-guard.ts:20`).
- **So "only Admin can see this tab" is expressed as**: a new href-less catalog key (a View-only tab row in ADR 0055 terms, `docs/adr/0055-view-and-edit-keys-per-page.md:29-31`) that no custom role holds on day one. Owner and Admin get it automatically. The Owner can later tick it for a custom role; this is the documented model.
  - If the owner means "never grantable to a custom role", that is a new concept, closest to `canDeleteNote`'s `grantsAll`. It would need a catalog flag (e.g. `builtInOnly`) honored by `normalizeRolePermissions` and shown locked in the grid. **Owner decision; I recommend the plain key.**
- **Data caveat (for the owner).** Every `results` holder already sees and sets per-Result "measured by" (`results-client.tsx:145-146,430-440`, `MeasuredBySelect`), and `GET /api/staff` is open to `results` (`app/api/staff/route.ts:15`). The Admin-only tab's value is the **cross-staff aggregate**, plus actor attribution from `admin_audit_log.actor_profile_id` (`lib/auth/audit.ts:18-19`; the Audit log page already resolves profile names, `audit-log/page.tsx:63-70`). The per-row fact is not secret.
- Glossary trap: "Owner" means both the **Result** Owner, the customer (`CONTEXT.md:81-83`), and the **Owner role** (`CONTEXT.md:346-348`). UI copy for the tab should say "Owner and Admin roles".

---

## 4. The Roles grid (`app/[lang]/settings/users/roles-tab.tsx`)

- **Rows** come straight from `PERMISSION_CATALOG` in catalog order, grouped into blocks by consecutive `group` (`GROUPS` :32-40). Telegram keys are rows too. **No indentation**: a tab key is a flat row whose label carries a hand-written suffix ("Customers: make changes (Customers page)", "Categories (Products tab)", `permissions.ts:29-31,42`). Because grouping is by *consecutive* entries, a new key must sit next to its group's other keys in the catalog, or the grid renders a second "General" header.
- **Cells** (`cell` :74-82): `grants_all` → checked and disabled, "Built-in: always every page"; a role the actor can't edit → disabled with the policy error; a key the actor lacks → disabled, "Your role doesn't have this page."
- **Toggling** (`toggle` :84-89) calls `togglePermission` (`lib/auth/permission-matrix.ts:31-48`). Ticking adds the `requires` closure, with the note "Also turned on X — Y uses it" (:32-36). Unticking a page also removes its **tabs**, found by `tabsOf` (:15-29) using `isTab` = admin-panel and no href (:10-13), with the note "Also turned off …" (:43-47). Unticking a key that a non-tab key requires is refused (:39-42). `requires` and `isTab` drive the grid's behaviour but not its layout.
- **Save** sends the whole set: PATCH `/api/admin/roles/:id` (:98-116), guarded `users` (`app/api/admin/roles/[id]/route.ts:21,46`). `updateRole` re-normalizes, runs the policy, uses an optimistic lock and audits (`lib/auth/roles.ts:86-146`). The audit diff labels keys from the catalog (`lib/auth/audit-diff.ts:23,27-38`).
- **Phone** (:144-201): a role picker, then one bordered card per group with one checkbox row per key. Same `cell`/`toggle`. Sticky Save bar.
- **Desktop** (:203-262): a table with a sticky "Page" column, one column per role (header has the member count, Unsaved badge, Save/Discard), and group header rows.
- **Header copy** (:136-138): "Members get exactly the pages their role has. New pages are off for custom roles until you turn them on."
- **A new tab key appears** as one more checkbox row in its group, desktop and phone, with no UI code change. Placed after `users` (`permissions.ts:25`), "Staff work (Users & permissions tab)" would sit under "Users & permissions" in General. Owner/Admin columns show it locked on; custom roles unticked. Ticking it ticks `users`; unticking `users` unticks it with a note. The pending PRD slice 03 replaces this with a row model: indented tab rows, View/Edit columns, an `unlocks` line (`.claude/PRD-permissions-view-edit/issues/03-roles-grid-view-edit.md`).

---

## 5. Tests that pin the catalog and guards (`lib/auth/__tests__/`)

| Test | Enforces | A new tab key must… |
|---|---|---|
| `permissions.test.ts:25-123` | Seed matrix: owner/admin hold all; privileged list owner/admin only (:75-91); every role holds its `requires` (:93-98); `customers-edit` shape (:109-113) | Pass automatically (not in seeds). **Add it to the privileged list** to pin "Admin only". |
| `permissions.test.ts:126-169` | Legacy-split equality: custom seed roles hold exactly the expansion of the old keys | Pass if **not** added to `ROLE_PERMISSIONS`. |
| `permissions.test.ts:171-247` | Every sidebar href has a key (:182-187); every href key is in the sidebar (:198-202); **"an Admin Panel key without a page of its own is a tab reached through one that has"** (:204-210); unique hrefs; `requires` targets exist; image pages require Media; Telegram set exact (:231-240) | Have no `href` and `requires` including an href key (e.g. `users`). |
| `permissions.test.ts:276-337` | `admin_roles` seed SQL and the data migrations' exact SQL | Untouched unless a migration grants it. |
| `permission-matrix.test.ts` | Toggle notes and tab cascade (:38-64) | Add "unticking users unticks the new key, with note". |
| `role-policy.test.ts` | Subset rule, Owner rules, normalize | Nothing new. |
| `page-keys-by-route.test.ts:31-74` | For listed folders, **every** guard call (regex `GUARD` :6 over `requireAdmin\|requireAnyAdmin\|requireAdminContext\|requireAdminPage\|assertAdmin\|assertAnyAdmin\|requireBearerOrAdmin`, plus `const PERM =`) names only that page's keys. Users row: `settings/users`, `app/api/admin/users`, `app/api/admin/roles`, `app/api/staff/telegram-operators`, `app/api/staff/[id]` → `["users"]` (:57) | **Fail** if a guard in those folders names the new key. Extend the row to `["users", "users-<tab>"]` (the PRD already plans "accepts a page's Edit and tab keys", PRD :180) or put its API in a new folder with its own row. `hasPermission(...)` is not matched, so computing a boolean in `page.tsx` is fine. A new guard helper name (e.g. `requireAdminTab`) would **escape** this regex and `settings-pages-guarded`'s `callsPageGuard` (`settings-pages-guarded.test.ts:24`), so reuse `requireAdminPage`/`requireAdmin`. |
| `customers-write-guard.test.ts` | AST: every write under Customers roots names a key whose closure includes `customers-edit`; no write anywhere left on `customers` | n/a (template for the PRD's `page-write-guard.test.ts`) |
| `settings-pages-guarded.test.ts:80-95` | Every `settings/**/page.tsx` calls `requireAdminPage` (or a guarding layout) | A sub-route tab page must call `requireAdminPage("<tab key>")`. |
| `settings-routes-guarded.test.ts` | Every `route.ts` under `app/[lang]/settings` has `await requireAdmin(Context)?(` per handler | Same, if a route lands there. |
| `admin-guard.test.ts`, `admin-can-see-cost.test.ts` | Guard helpers against a fake DB with seeded roles | Nothing new. |
| `app/[lang]/settings/customers/import/__tests__/page-gate.test.tsx` | Tab-key template: catalog shape, "held by Owner and Admin only", route refuses others, link only offered with the key | **Copy this pattern** for the new tab. |
| `app/[lang]/settings/users/__tests__/users-render.test.tsx:34` | Renders each of the four Users tabs | Update for the new tab and its prop. |

Risk gate: `lib/auth/**` and `app/*/settings/users` are ACCESS paths in `scripts/pr-risk.mjs:64-86`, so these PRs wait for the owner.

---

## 6. Redesign of in-page tab permissions

### 6.1 Is the pending View/Edit PRD's tab-row design enough?

What it gives (PRD `.claude/PRD-permissions-view-edit/permissions-view-edit-prd.md`, ADR 0055):
- **The key scheme is enough to express "a tab only some roles can see"**: `<page>-<tab>` (View, `requires: [<page>]`) plus `<page>-<tab>-edit` (PRD :72; ADR 0055 :29-31). `isTab`/`tabsOf`/`togglePermission`, the subset rule and `grants_all` all work unchanged (PRD :80, :166). A View-only staff-work tab is exactly a "tab row" with no Edit key, like Audit log (PRD :76).
- The grid gets indented tab rows (slice 03).

What it leaves undesigned:
1. **Nothing hides a tab or refuses its `?tab=`.** The PRD's page-side story is `canEdit` / `canEditTab` for read-only mode (PRD :170-174). Its own first tab row, **Users › Roles** (`users-roles`), needs the Roles trigger hidden, `?tab=roles` refused, `listRoles()` not loaded (today unconditional, `users/page.tsx:25`) and `GET /api/admin/roles` moved off `users` (`route.ts:17`). None of that is specified. Today `parseUsersTab("roles")` opens it for anyone with `users` (`users/tabs.ts:4-7`).
2. **Tab ids and keys are unrelated strings in eight-plus places** (§2). Nothing ties `shipping-couriers` to `/settings/shipping/couriers` or `users-roles` to the `"roles"` trigger. A tab key can be added and enforced nowhere: `categories` is already "a View that isn't" (ADR 0055 :74-76 calls this out).
3. **Hiding a trigger isn't protection when the page loads every tab's data up front** (Users does). CONTEXT forbids hiding as the only protection (`CONTEXT.md:344`).
4. **The grid's "parent" for a tab row must be inferred from `requires`**, which is ambiguous for multi-parent keys (`customer-import` requires `["customers", "customers-edit"]`, `customer-fittings` likewise). Indentation and order need an explicit "this key is tab X of page P".
5. **Labels carry hand-written "(… page)" / "(… tab)" suffixes** that the indented grid makes redundant.
6. **No test links a tab key to its enforcement point.**

### 6.2 Design A (recommended): a tab registry plus a server tab resolver

One code file declares every keyed tab: its page, its id (the `?tab=` value), its label, and its key. The page's tab bar, the `?tab=` parser and the Roles grid all read it.

```ts
// lib/auth/page-tabs.ts  (pure: no server imports, so client code can import labels/types)
export type PageTab = {
  id: string;                 // the ?tab= value
  label: string;
  key?: Permission;           // View key for a tab row; absent = follows the page
  editKey?: Permission;       // e.g. "categories" (PRD decision 4), later "users-roles-edit"
  href?: string;              // sub-route tabs: "/settings/shipping/couriers", "/settings/customers/import"
};
export const PAGE_TABS = {
  users: [
    { id: "members", label: "Members" },
    { id: "profiles", label: "Staff profiles" },
    { id: "roles", label: "Roles" },                       // PRD slice: add key "users-roles", editKey "users-roles-edit"
    { id: "telegram", label: "Telegram" },
    { id: "staff-work", label: "Staff work", key: "users-staff-work" },
  ],
  // later: products (categories editKey), shipping (couriers href+key), customers (import href+key), campaigns (send editKey)…
} as const satisfies Partial<Record<Permission, readonly PageTab[]>>;

export function visibleTabs(page, perms): PageTab[]           // drops tabs whose key isn't held
export function resolveTab(page, requested, perms): { tab: TabId; tabs: PageTab[] }
// requested ∈ visible ? requested : first visible. A hidden tab's id is never returned.
```

Server page (Users):

```ts
const ctx = await requireAdminPage("users", locale);
const { tab, tabs } = resolveTab("users", (await searchParams).tab, ctx.permissions);
const has = (id) => tabs.some((t) => t.id === id);
const staffWork = has("staff-work") ? await loadStaffWork().catch(() => null) : undefined; // never loaded otherwise
<UsersClient tabs={tabs} initialTab={tab} … />
```

Client: `users-client.tsx` maps `tabs` to `TabsTrigger`/`TabsContent` instead of hard-coding four (:155-158), and `selectTab` validates against `tabs`. An optional shared `components/settings/page-tab-list.tsx` (triggers plus `?tab=` sync) later removes the duplicated `selectTab` in Users, Media, Analytics and Customers.

APIs and actions behind a keyed tab call `requireAdmin("<tab key>")`. Sub-route tabs (`href`) call `requireAdminPage("<tab key>")`, as `customers/import/page.tsx:17` does. No new guard name, so the regex tests keep seeing them (§5).

Tests (new `lib/auth/__tests__/page-tabs.test.ts`):
- every registry `key`/`editKey` is an admin-panel catalog key with no href whose `requires` closure includes the registry's page;
- every href-less admin-panel key is either a registry tab key, an `-edit` key (PRD), or on an explicit capability list (`customers-edit`, `customer-fittings` today), so no orphan tab keys;
- `resolveTab` falls back for `?tab=<hidden>`, and never returns a hidden tab;
- for each page in the registry with a keyed tab, its `page.tsx` calls `resolveTab("<page>"` (regex, same style as `settings-pages-guarded`);
- for each `href` tab with a key, that route's `page.tsx` guards with that key.

**Fit with the PRD.** It **keeps** the PRD's key scheme, ADR 0055, `togglePermission` and the migration, and **replaces only the unspecified implementation** of tab rows. It is the foundation the PRD's slices then use:
- Slice 03's "row model (a pure function from the catalog to rows)" reads `PAGE_TABS` for indentation, order and the row label, rather than inferring a parent from `requires`.
- Slice 01 adds `users-roles`, `shipping-couriers` and so on to the catalog **and** a `key` on the matching registry entry. That makes the tab actually disappear, which the PRD can't do today.
- Slice 04's Users group then only moves the Roles API guards.

The PRD needs a one-paragraph amendment (and ADR 0055 a consequence line): "A tab row's View key hides the tab through `lib/auth/page-tabs.ts`; a hidden tab's `?tab=` falls back to the first visible tab, its data isn't loaded, and its APIs refuse."

### 6.3 Design B (smaller): tab metadata on the catalog entry

Add `tab?: { of: Permission; id: string }` to `CatalogEntry` (`permissions.ts:13-20`), e.g. `{ key: "users-staff-work", …, requires: ["users"], tab: { of: "users", id: "staff-work" } }`. Add a helper `hiddenTabIds(page, perms)`. Each page's existing parse function takes an `exclude` list (`parseUsersTab(v, hiddenTabIds("users", ctx.permissions))`), and the page filters its own hard-coded triggers.
- Pros: one file, catalog stays the single source; the grid's row model gets an explicit parent.
- Cons: ungated tabs stay hand-rolled in each page's `tabs.ts`, so tab ids are still duplicated (catalog `id` vs `USERS_TABS`). It needs a test that each `tab.id` appears in its page's tab list, and every page needs its list importable. It doesn't help sub-route tabs, and labels stay split.

Design B is a fine stop-gap if only Users needs it now. Design A is better once the PRD's three tab rows (Users › Roles, Shipping › Couriers, Campaigns › Send) land.

### 6.4 Smallest first slice (Design A, Users only), shippable before the PRD

1. `lib/auth/permissions.ts`: insert after `users` (:25)
   `{ key: "users-staff-work", label: "Staff work (Users & permissions tab)", group: "General", surface: "admin-panel", requires: ["users"] }`.
   Use `requires: ["users", "results"]` instead if the tab shows Results' customer details: then a custom role ticked for it can also open Results, and unticking `results` cascades through `tabsOf`. **Owner decision.**
   No migration: Owner and Admin get it via `grants_all`; custom roles don't.
2. `lib/auth/page-tabs.ts`: `PAGE_TABS.users` (5 entries), `visibleTabs`, `resolveTab`. `app/[lang]/settings/users/tabs.ts` becomes a thin wrapper or goes away.
3. `app/[lang]/settings/users/page.tsx`: `resolveTab`; load staff-work data only when visible; pass `tabs`.
4. `users-client.tsx`: render triggers and contents from `tabs`; new `staff-work-tab.tsx`.
5. Data: server loader (e.g. `lib/staff/work.ts`, the data shape is Research A's). If it needs an API (filters, paging), use `app/api/admin/staff-work/route.ts` with `requireAdmin("users-staff-work")`, and add a `page-keys-by-route.test.ts` row `[["app/api/admin/staff-work"], ["users-staff-work"]]`. If a server action lands in `settings/users/`, widen that row (:57) to `["users", "users-staff-work"]`.
6. Tests:
   - `permissions.test.ts`: add to the privileged list (:76-86); the tab test (:204-210) covers it automatically.
   - `permission-matrix.test.ts`: unticking `users` drops it, with the note.
   - `page-tabs.test.ts`: registry ↔ catalog, `resolveTab` fallback.
   - Users page test (pattern `customers/import/__tests__/page-gate.test.tsx`): Owner/Admin get the trigger and the data. Manager, and a custom role with `users` only, get neither, and `?tab=staff-work` lands on Members.
   - API route test: 403 without the key.
   - `users-render.test.tsx`: include the tab.
7. `CONTEXT.md`: amend **Users & permissions** (:330-332, add the tab and that it needs its own key); add a short glossary entry for the tab. Add an ADR (or amend 0055) for "tabs are declared in `lib/auth/page-tabs.ts`".
8. The Roles grid needs **no code change**: the key shows as a flat row under General; slice 03 indents it later.
9. Owner review: ACCESS paths (`scripts/pr-risk.mjs:64-86`).

### Open owner decisions
- Owner/Admin by default but grantable (recommended), or never grantable to custom roles (needs a new `builtInOnly` concept, like `canDeleteNote`'s `grantsAll`)?
- `requires: ["users"]` or `["users", "results"]` (does the tab show customer details from Results)?
- Tab name and id ("Staff work" / `staff-work`, or "Activity").
- Design A now (registry), or Design B / hand-rolled for this one tab and the registry with the PRD?
