# Research C: how the "Staff activity on Results" tab should look and be built

Repo: /home/user/mp. Read-only research, 2026-12-21. Paths are repo-relative.

---

## 1. Users & permissions page structure

### Server component: `app/[lang]/settings/users/page.tsx`
- Async Server Component, `export const runtime = "nodejs"` (:9).
- Guard: `const ctx = await requireAdminPage("users", locale)` (:21). `requireAdminPage` (lib/auth/admin.ts:186-202) redirects to login when signed out and to `/settings?denied=users` when the role lacks `users`.
- Reads `searchParams.tab` (:22) and passes `parseUsersTab(tab)` as `initialTab` (:32).
- Loads 4 lists in parallel, each `.catch(() => null)` so one failure does not break the page (:24-29):
  `listMembers()`, `listRoles()`, `listStaffProfiles({ includeArchived: true })`, `listTelegramLinks()`.
- Serialises the actor for the client: `{ memberId, isOwner, grantsAll, permissions: [...ctx.permissions] }` (:33-38). Note: `ctx.grantsAll` is already available here; `AdminContext` (lib/auth/admin.ts:18-29) has `isOwner`, `grantsAll`, `permissions: ReadonlySet<Permission>`.
- Passes `initialMembers/Roles/Profiles/Telegram` (undefined when the load failed) (:40-43).

### `app/[lang]/settings/users/tabs.ts`
- `USERS_TABS = ["members","profiles","roles","telegram"] as const` (:1), `parseUsersTab()` falls back to `"members"` (:4-7).
- Same shape as `app/[lang]/settings/analytics/tabs.ts` (ANALYTICS_TABS + labels + parse) and `customers/views.ts`.

### Client: `app/[lang]/settings/users/users-client.tsx` ("use client")
- Header: `<h1>Users &amp; permissions</h1>` + `<InfoTip label="About Users & permissions">` (:149-155). Wrapper `div.space-y-6`.
- Tabs: `components/ui/tabs.tsx` `Tabs/TabsList/TabsTrigger/TabsContent`, controlled `value={tab}` (:157-163). Default (segmented) variant.
- URL sync: `selectTab()` parses, sets state, `window.history.replaceState` with `?tab=` (:140-146) — no router navigation, so the server component does NOT re-run on tab switch.
- TabsContent: members/profiles are mounted only when active; roles/telegram use `forceMount className="pt-4 data-[state=inactive]:hidden"` to keep their state (:187, :196).
- Reload helpers use `fetch("/api/admin/users")`, `/api/staff?includeArchived=1`, `/api/staff/telegram-operators` inside `useEffect` with a `skipFirstFetch` ref (:25-87, :111-125). These effects are grandfathered: `eslint-suppressions.json:510-514` allows 4 `mp/no-effect` in this file. **A new effect here raises the count and fails lint.**
- Cross-tab navigation: Members → "N profiles" button calls `selectTab("profiles")` and scrolls to `#profiles-<memberId>` (:174-180).

### Tab layouts
- **Members** (`members-tab.tsx`): action row (`InviteDialog` button right-aligned) → loading spinner / `"No members yet."` (`py-10 text-center text-sm text-muted-foreground`) → **phone: stack of `Card`s** (`space-y-3 sm:hidden`, :238) / **desktop: `Card` wrapping shadcn `Table`** (`hidden min-w-0 sm:block`, :263). Status pills are hand-rolled spans (`StatusPill`, :31-49). Relative dates: `const [nowMs] = useState(() => Date.now())` + `formatAdminRelative` + `suppressHydrationWarning` (:72, :207-208, :297).
- **Staff profiles** (`profiles-tab.tsx`): intro `<p className="text-sm text-muted-foreground">` + "Show archived (n)" `Switch` (:69-79); then one `Card` per Member (`id="profiles-<memberId>"`, header row with email + role chip `rounded-full border px-2 py-0.5 text-xs text-muted-foreground`, `ul.divide-y` of profiles, archived rows `opacity-60`) (:81-236). Same layout on phone (rows go `flex-col` → `sm:flex-row`).
- **Roles** (`roles-tab.tsx`): intro text + "New role" button; desktop permission matrix grid; phone = role `Select` + per-role checklist (`space-y-3 sm:hidden`, :145).
- **Telegram** (`telegram-tab.tsx`): Cards (`flex flex-col gap-3 p-4 sm:flex-row`), empty line "No one yet. Link the staff profiles…" (:258).
- Pinned by `components/settings/settings-mobile.check.ts:28-34`: members-tab must keep `flex min-w-0 flex-col gap-1`, `w-full min-w-0 sm:w-40`, `space-y-3 sm:hidden`, `hidden min-w-0 sm:block`; profiles-tab must keep `flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center` and `min-w-0 break-all font-medium`.

### Phone layout of the page
- No page max-width; the settings shell (`app/[lang]/settings/layout.tsx` → `SettingsSidebarNav`) supplies gutters.
- `TabsList` default variant is a single un-wrapped row that **collapses into one full-width menu button** when it overflows (components/ui/tabs.tsx:84-99, :137-160, guard asserted by `components/ui/tabs-mobile.test.ts`). With a 5th trigger the strip will collapse on phones; that is the intended behaviour, not a bug. Never add `overflow-x-auto`/`flex-wrap` to the strip (test forbids it).

### Existing tests for this page
- `app/[lang]/settings/users/__tests__/users-render.test.tsx`: `renderToString(<UsersClient …/>)` in node env with `sonner` mocked; `it.each(["members","roles","profiles","telegram"])` asserts the heading and per-tab content (e.g. "sg@mpillow.com", "Invited", "1 profile", "Kai Lin", not ">Old<", "Fulfilment", "Page Builder", "Reply to Google reviews"). Actor fixture `{ memberId:"m1", isOwner:true, grantsAll:true, permissions:[] }`.
- **`.claude/skills/preview/map.test.ts:89`** asserts the users page tabs equal exactly `["Members","Staff profiles","Roles","Telegram"]` (map.mjs scrapes plain `<TabsTrigger …>Text</TabsTrigger>` from the folder, lib/map.mjs:107-122). A plain-text 5th trigger **breaks this test** — update it. `vitest related` will not catch it (it reads files, not imports); `pnpm test` / CI will.

---

## 2. Design system and constraints

### components/ui (shadcn "new-york", lucide icons, `components.json`)
Relevant primitives: `table.tsx` (Table/TableHeader/TableBody/TableRow/TableHead/TableCell), `table-sticky.ts` (`stickyFirstColumnHeadClassName/CellClassName`), `tabs.tsx` (variants `default`/`line`, size `lg`), `badge.tsx` (default/secondary/destructive/outline), `select.tsx` (+ `SelectGroupLabel`; becomes a sheet on phones), `date-picker.tsx` (`DatePicker`, `DateRangePicker` {value:{from,to} yyyy-MM-dd, onChange, unit "day"|"month", min, max, clearable, aria-label}, `DateTimePicker`, helpers `formatYmd/parseYmd/dateLabel/isYmd`), `avatar.tsx`, `card.tsx` (Card/CardHeader/CardTitle/CardDescription/CardContent/CardFooter/CardAction), `skeleton.tsx`, `info-tip.tsx`, `pagination.tsx` (Pagination/…Link/Previous/Next/Ellipsis), `checkbox`, `switch`, `tooltip`, `popover`, `sheet`, `dialog`, `button` (all sizes reach 44px on phones, asserted by `touch-target-baseline.check.ts`).

### components/settings (Admin Panel building blocks)
- `empty-state.tsx` → `EmptyState({ icon?, action?, className, children })` dashed rounded box.
- `mobile-list.tsx` → `MobileList` (`ul`, `md:hidden`, rounded border, divide-y) + `MobileListRow({ href?, onClick?, label?, actions?, children })` (min-h-14 row, chevron when tappable, `active:bg-press`).
- `stat-tile.tsx` → `StatTile({ label, value, hint?, icon?, loading? })` (used by Orders, Costings, Campaign results).
- `working-as-picker.tsx` ("Working as" / "Who are you?"), `components/results/measured-by-select.tsx` (`MeasuredBySelect`, grouped by Member via `staffGroupsOf`, "by user" option, "(archived)").

### Design/rules docs
- No DESIGN.md or UI style guide exists. UI rules live in: `CONTEXT.md` (terms), `eslint-rules/*` (below), `*.check.ts` token asserts (`components/ui/pressed-state.check.ts`: every tappable thing has an `active:` style, phones never get `hover:`; `touch-target-baseline.check.ts`: 44px; `components/settings/settings-mobile.check.ts`, `mobile-touch.check.ts`), `.claude/rules/money.md` (money paths only).
- `.claude/PRD-permissions-view-edit/permissions-view-edit-prd.md` (status Ready, all slices "todo", ADR `docs/adr/0055-view-and-edit-keys-per-page.md` Accepted) already designs **in-page tab permissions**: a tab that is a different job gets an href-less key `<page>-<tab>` with `requires: [<page>]` (and `<page>-<tab>-edit` if it writes); grants_all roles get new keys automatically; custom roles get them only when ticked; the Roles grid shows tab rows indented under their page; the server page passes `canX` props ("There is no client permissions hook"). It already plans `users-roles` for Users & permissions › Roles. This is the scheme a "Staff activity" tab should plug into.

### ESLint rules a new client component must satisfy (eslint.config.mjs; lint has no warnings, every rule is error; inline `eslint-disable` is inert: `linterOptions.noInlineConfig: true`)
| Rule | What it forbids | Scope |
|---|---|---|
| `mp/no-effect` (eslint-rules/no-effect.mjs) | Any mention of `useEffect`, `useLayoutEffect`, `useInsertionEffect`, framer/dnd-kit effect hooks (imports, aliases, `React.useEffect`). Message: derive in render; do work in the event handler; load data in a Server Component/loader/server action; `useSyncExternalStore`; reset with `key`; ref callback; or use/add a hook in `hooks/`. | all product code except `hooks/**`, `components/ui/**`, tooling |
| `mp/no-comment` | Every comment line. Only a `ponytail:` comment (≤4 lines, a deliberate shortcut naming its ceiling and upgrade path), `// @vitest-environment <env>` as first line of a test, `/*turbopackIgnore: true*/`. Also string-only statements other than React/Next directives. | all product code except `components/ui/**`, tooling |
| `mp/no-native-date-input` | `<input type="date|datetime-local|month|week">` → use `DatePicker`/`DateRangePicker`/`DateTimePicker`. | all |
| `mp/brand-name` | "Money Pillow" in any string/JSX → "Mpillow". | all |
| `mp/telegram-link` | Raw URLs in Telegram message templates (only in files importing `@/lib/telegram/`). | all |
| `mp/positioned-scroller` | `overflow-auto/scroll` on a non-positioned element. | configurator folders only (not settings) |
| Import bans | `shopify` path segments, `shopify_*` tables, importing from `scripts/`. | all |
| React Compiler rules from eslint-config-next, promoted to error | `react-hooks/set-state-in-effect`, `refs` (reading `ref.current` in render), `purity` (e.g. `Date.now()` in render → use `useState(() => Date.now())` as members-tab does), `immutability`, `preserve-manual-memoization`, `static-components`, `exhaustive-deps`, plus `@typescript-eslint/no-unused-vars`, `no-explicit-any`. | all |
- Baseline: `eslint-suppressions.json` holds grandfathered counts (cannot be edited by agents: settings deny + guard.mjs blocks `--suppress-all/--suppress-rule`). A new file has a zero allowance.
- Sanctioned effect wrappers in `hooks/`: `use-keyed-load.ts` (`useKeyedLoad(key, load)` → `{data,error,loading,last,reload}`; used by Analytics tabs and `results/unlink-customer-dialog.tsx`), `use-debounced-callback.ts`, `use-media-query.ts`, `use-mobile.ts`, etc.

---

## 3. Comparable screens to borrow from

### Audit log — `app/[lang]/settings/audit-log/page.tsx` (pure Server Component, no client file)
- `requireAdminPage("audit-log")`; filter = **chip Links** built from `searchParams.entity` (`chip()` :76-90: `rounded-full border px-3 py-1 text-xs`, active `border-primary bg-primary/10 text-primary`, phone `max-md:min-h-11 max-md:px-4`, `active:bg-press`).
- Query: `admin_audit_log` newest first `.limit(200)` — **no pagination**.
- Resolves `actor_profile_id` → `mp_staff.name` and shows **"email as Profile"** (:62-74, :170-174) — the existing way to show "who did it" (Member login + Staff profile).
- Phone: `MobileList` rows, expandable with `<details>` (:118-150). Desktop: `hidden md:block` plain `<table>` inside `min-w-0 overflow-x-auto rounded-lg border` (asserted by settings-mobile.check.ts:25-26).
- Empty: `EmptyState` "No admin actions recorded yet."
- Header: `h1.text-2xl.font-semibold.tracking-tight` + `InfoTip`.

### Results list — `app/[lang]/settings/results/results-client.tsx` + `page.tsx`
- Server page loads first page + counts + staff profiles, passes `initialData` and `can*` booleans from `hasPermission` (page.tsx:19-42). Staff list for non-`users` holders goes through `withoutLoginEmails()` (page.tsx:32) — on Users & permissions the viewer has `users`, so login emails are fine.
- Client URL state via `useSearchParams` + `replaceState` (`parseQueueView/queueViewQuery`, lib/results/queue-view.ts:18-34: `tab`, `q`, `source`, `order`). There is no measured-by filter on Results today.
- A Result has **no human number**: rows show the customer's `data.name` (bold) and `customer_email` (muted) (:1435-1450, :1513-1517); detail link `withLocale("/settings/results/<id>", locale)` (:1427, :1503). Detail page heading is just "Result".
- Columns (desktop `Table className="table-fixed"`, `hidden md:block`): Customer (17%), Build, Channel (7rem; `rowChannel()` from lib/results/queue-row.ts:206 → "Online" | "In store" | "Assist link", plus location name for In store), Status (`statusLines`), Amount (right, `tabular-nums`, "Paid/Quoted/Held/…"), actions. Whole row clickable (`role="button"`, Enter/Space → router.push).
- Phone: `MobileList` + `MobileListRow href=…` with name / email / build lines / status lines.
- Status tabs with count bubbles; labels `BUCKET_LABELS` (lib/results/result-stage.ts:131: "To do", "Waiting on customer", "Done", "Dropped") + "Archived".
- Large list: server returns a page, "Load more" button + "Load all" banner; `Showing N result(s) / Loaded X of Y` (:1311-1316, :1543-1553).
- "Measured by" UI: `result-measured-by-card.tsx` label "Measured by"; select placeholder "Who measured?"; values "by user" or a Staff profile; text fallbacks in lib/results/measured-by.ts:60-75 ("Nobody chosen", "A staff profile that no longer exists").

### Per-person summary / stats
- No leaderboard exists. Closest: `StatTile` rows (orders-client, costings page, campaigns/results-panel.tsx), the Analytics card pattern (Card + CardHeader/CardTitle + InfoTip + `CouldNotLoad` retry, RetentionTab.tsx:24-70), and the Profiles tab's "Card per Member, rows per profile" grouping, which is the natural grouping for "per Staff profile under its login".

### Date range filters
- `DateRangePicker` from `components/ui/date-picker.tsx`: Orders (`orders-client.tsx:462-472`, `clearable`, aria-label "Order dates"), Analytics header (`AnalyticsClient.tsx:263`, `unit="month"`, aria-label "Period"). `settings-mobile.check.ts:83` pins its phone button classes.

### Pagination
- `components/ui/pagination.tsx` used by Orders/Customers/Products ("Showing a to b of n" + numbered pages, orders-client.tsx:626-690). Results uses "Load more".

### Lazy tab data without effects (the pattern to copy)
- Customers page: server loads a tab's data only when it is the initial view (`view === "followups" ? readFollowUpsList(...) : Promise.resolve(undefined)`, customers/page.tsx:50-57); the client fetches once **in the tab-select event handler** when the tab is first opened (customers-page-tabs.tsx:56-74), then mounts the tab with `forceMount={seen || undefined}` + `data-[state=inactive]:hidden` (:123-140). FollowUpsTab keeps `initialData` vs. later reloads and guards stale responses with a counter ref (followups-tab.tsx:45-97).
- Analytics tabs: `useKeyedLoad(key, () => serverAction(...))` with a `"use server"` action that calls `assertAdmin("<key>")` first (retention-actions.ts:1-11).

### Components/files the new tab should reuse
`Tabs*` (ui/tabs), `Card`, `Table*`, `MobileList`/`MobileListRow`, `EmptyState`, `StatTile`, `DateRangePicker`, `Select` (+`SelectGroupLabel`, grouped by Member like `staffGroupsOf`), `InfoTip`, `Skeleton`, `Badge` or the profiles-tab chip span, `formatAdminDate`/`formatAdminDateMY`/`formatAdminRelative` (lib/format/admin-date.ts, Asia/Singapore), `rowChannel` (lib/results/queue-row.ts), `BUCKET_LABELS`/`rowBucket`/`rowStatus` (lib/results), `withLocale`/`getLocaleFromPathname`, `useKeyedLoad` (hooks/).

---

## 4. Data loading pattern

- Admin Panel pages fetch in the **Server Component** and pass props (`initialData`, `initialX`) plus `canX` booleans computed with `hasPermission(ctx, key)` on the server. No client permissions hook (PRD view-edit). Examples: users/page.tsx, results/page.tsx, orders/page.tsx, customers/page.tsx, analytics/page.tsx.
- Later reloads / filter changes: older pages `fetch('/api/...')` in grandfathered effects; new code must use an event handler, a server action, or `useKeyedLoad` (no new `useEffect`). URL state with `replaceState` (Users, Results, Customers, Analytics) or `?param` Links that re-render the server page (Audit log chips).
- Each server load is `.catch(() => null)`-tolerant and the client shows a "Couldn't load…" state with retry.
- Large lists: server pages slice (`limit 20` Orders, queue page for Results, `limit(200)` Audit log), with "Load more" (Results) or numbered `Pagination` (Orders/Customers/Products). Counts come from a separate count query.
- Guard tests that constrain where checks go:
  - `lib/auth/__tests__/page-keys-by-route.test.ts:55` — every `requireAdmin*/assertAdmin*` call in `app/[lang]/settings/users`, `app/api/admin/users`, `app/api/admin/roles`, `app/api/staff/telegram-operators`, `app/api/staff/[id]` must name `"users"` only. **A server action in the users folder guarded by a new key (e.g. `assertAdmin("users-staff-activity")`) fails this test until the entry's key list is widened.**
  - `settings-routes-guarded.test.ts`: any `route.ts` under `app/[lang]/settings` must `await requireAdmin(Context)?(` per handler.
  - `settings-pages-guarded.test.ts`: every settings `page.tsx` calls `requireAdminPage`.
  - `permissions.test.ts:75-91`: "only owner and admin hold the privileged permissions" (add a new key here); `:204-210` an href-less admin-panel key must `requires` a key that has a page.
- Security rule from CONTEXT (Permission, "_Avoid_: hiding a page in the sidebar as the only protection"): the data must not leave the server for a viewer who may not see the tab — gate the **load** in page.tsx and any action/route, not only the trigger.

---

## 5. Copy and terminology (CONTEXT.md)

| Use | Meaning | Avoid |
|---|---|---|
| **Admin Panel** (:318) | the back office | "Settings" as a product name |
| **Staff** (:326) | a signed-in active Member, collectively | "admin" in product language when you mean Staff; treating every signed-in user as staff |
| **Member** (:334) | one login (`admin_users`), holds one Role | "admin user", "user" (collides with Customer / `by_user`); a Member as a person |
| **Staff profile** (:350) | the named **person** (`mp_staff`) under a Member; Results are "measured by" one; archived, never deleted, keeps its name on old Results | **"staff member"** (ambiguous); treating a profile as a login |
| **Role** / **Owner** / **Admin** (:338, :346) | Owner and Admin are built-in, grant every permission incl. future pages | code checking role names ("code checks Permissions, never role names") |
| **Permission** (:342) | one catalog key per page/tab | "scope"; hiding in the sidebar as the only protection |
| **Result** (:50) | a customisation submission; groups *To do / Waiting on customer / Done / Dropped / Archived* | calling it an Order |
| **Measured by** | UI label (result-measured-by-card.tsx); value "by user" (customer measured themselves) or a Staff profile; "Nobody chosen" | |
| **Working as** | shared-login picker; "attribution, never authorisation"; names the profile in the Audit log | |
| Audit log actor | "email as Profile" (audit-log/page.tsx:72-74) | |
| **Owner** (of a Result, :81) | a Result's token holder or matching Customer | do not call the customer "Owner" in this tab; say customer name/email |
| Brand | "Mpillow" | "Money Pillow" (lint) |
Users & permissions (:330) tabs listed in CONTEXT: "Members, Staff profiles, Roles (the permission matrix) and Telegram" — a new tab means amending this entry.

Copy style seen in the page: sentence case, short plain sentences, `Couldn't …` errors, `No … yet.` empties, counts as "1 profile / 2 profiles", relative times "2d ago".

Suggested copy: tab "Staff activity" (fits the strip; "Staff" as the collective is allowed, "staff member" is not). Intro: "Which Staff profile measured or worked on each Result. Only roles with this tab see it." Empty: "No Results in these dates." Column heads: "Staff profile", "Login", "Measured", "Other work", "Last worked on"; Result list: "Result", "Channel", "Status", "Measured by", "Worked on by", "Date". Unattributed buckets: "by user" (customer measured), "Nobody chosen", "A staff profile that no longer exists" (reuse measured-by.ts strings).

---

## 6. How UI changes are verified

### Preview skill (`.claude/skills/preview/preview`, no SKILL.md; usage in its header and in `hooks/stop-check`)
- `preview shoot [opts] <page>...` starts a **fake Supabase** (lib/fake-supabase.mjs, PostgREST/Auth/Storage stand-in fed by `fixtures/*.mjs`, schema read from `supabase/migrations`) and `next dev -p 3100` with real keys withheld, signs in as a fixture user via a session cookie, screenshots desktop + phone (full page), and reports HTTP/page/console/server errors and tables the page read that had no rows. Exits 1 on problems. Shots go to `.preview/shots/<stamp>/`.
- Options: `--as <email>` (fixture user), `--scenario <name>`, `--desktop|--phone`, `--width`, `--click <tab/text>`, `--wait-for <text>`, `--element <css>`, `--dark`, `--viewport-only`, `--plan file.json`.
- `preview map users` → `/settings/users` and per-tab `--click 'Staff profiles'` commands. Prefer the URL form (`'/settings/users?tab=<tab>'`) for a new tab: on a phone the tab strip collapses into a menu so `--click` on the trigger may not find a visible tab.
- Signed-in Staff session is needed (it's an Admin Panel page). Base fixtures (`fixtures/base.mjs`): `owner@preview.local` (Owner, grants_all), `staff@preview.local` (custom role, **no pages**: opening the page redirects to `/settings?denied=users`), `clerk@preview.local`, `crm@preview.local`. **There is no fixture user with a custom role that holds `users`** → to show "tab absent for a custom role", add one in a new fixture file (e.g. `fixtures/staff-activity.mjs` adding an `admin_roles` row `{ key:"people", grants_all:false, permissions:["users"] }`, an `admin_users` row and a `users` entry; files merge by table). Scenario `shared-login` gives the Owner login two profiles (Amy, Ben). `fixtures/fittings.mjs` has profile "Sophie" (`…0a5`) and several Results fixtures have `measured_by_type:"staff", measured_by_staff_id:"…0a5"`. If the data comes from an RPC/view, add a stand-in under the fixture's `rpc` (otherwise the fake returns an empty value of the right shape and logs a note).
- Stop hook (`hooks/stop-check`): if a page-rendering file changed since last look, the session is sent back once to `preview shoot` each changed page, read the screenshots, and send them to the user; or `preview skip "<why>"`.
- Playwright is global (`/opt/node22/bin/playwright`, browsers in `/opt/pw-browsers`).

### Unit/render tests
- Pattern 1, client render: `users-render.test.tsx` (`renderToString`, node env). Radix renders every `TabsTrigger` label but only the active `TabsContent` (unless forceMount), so `expect(html).not.toContain("Staff activity")` is a valid absence check for the trigger.
- Pattern 2, server page with a mocked guard: `app/[lang]/settings/customers/[id]/__tests__/customer-page-people.test.tsx` mocks `@/lib/auth/admin` (`requireAdminPage: async () => ({ permissions: new Set(h.permissions), grantsAll: false, … })`) and `@/lib/supabase/server` (with `fakeSupabaseAdmin` from `lib/supabase/__tests__/fake-admin.ts`, recording reads), imports the page, `renderToStaticMarkup(await Page({ params, searchParams }))`. Use this to prove a custom role with only `users` gets no trigger **and the activity loader is never called / no read of the activity tables happens**.

### What a worker should run to prove "renders for Admin, absent for a custom role"
1. `pnpm test settings/users lib/auth .claude/skills/preview/map.test.ts` — extended `users-render.test.tsx` (Owner/Admin actor with data → trigger + rows; custom actor → no trigger; `initialTab="activity"` for a custom actor → Members shown), a new server-page test (loader not called without the key), `tabs.ts` fallback test, `permissions.test.ts` privileged list, `page-keys-by-route.test.ts`, updated `map.test.ts:89`.
2. `pnpm lint` (the edit hook already lints each file), `pnpm typecheck`.
3. `pnpm checks components/settings/settings-mobile.check.ts components/ui/touch-target-baseline.check.ts components/ui/pressed-state.check.ts` (and `pnpm checks <changed files>` runs the checks in each changed file's folder; `app/[lang]/settings/users` has none of its own).
4. Screenshots:
   - `.claude/skills/preview/preview shoot '/settings/users?tab=activity'` (Owner, desktop + phone)
   - `.claude/skills/preview/preview shoot --scenario shared-login '/settings/users?tab=activity'` (two profiles on one login)
   - `.claude/skills/preview/preview shoot --as people@preview.local '/settings/users?tab=activity'` (custom role with `users`: lands on Members, no Staff activity in the strip)
   - `.claude/skills/preview/preview shoot --as staff@preview.local /settings/users` (no `users`: denied notice)
   Then read the PNGs and send them to the user.

---

## 7. `pnpm checks` and the hooks a worker will hit

- `pnpm checks` = `node scripts/checks.mjs`: runs every git-tracked `*.check.ts` with `tsx` (6 in parallel, 120 s each), skipping a LIVE set (need `.env.local`/running site) and a NEEDS_DB set (need `CRM_CHECK_DATABASE_URL`). `pnpm checks <file>…` runs a named check, or the checks in the folder of any other named file. Exit 1 on any failure.
- `pnpm ci` = lint → typecheck (`next typegen && tsc -p tsconfig.ci.json`) → `vitest run` → checks → `next build` → bundle budget.
- `.claude/hooks/verify.mjs`:
  - `edit` (PostToolUse on Edit/Write): eslint on the written file against the baseline (`--pass-on-unpruned-suppressions`); a count that rose (e.g. a new `useEffect` or a comment) exits 2 and sends Claude back.
  - `task` / `stop`: for every file changed vs origin/main: eslint (pruning lowered counts), then `vitest related --run <changed>` and `scripts/checks.mjs <changed>`; exits 2 on failure; gives up after 3 failed attempts on the same tree. Needs node_modules.
- `.claude/hooks/guard.mjs` (PreToolUse on Bash and MCP) blocks: discarding uncommitted work (`reset --hard`, checkout/restore over changes, `clean`, `stash drop`), force pushes, pushes to main, `--no-verify`; destructive SQL (DROP TABLE/SCHEMA/DATABASE, TRUNCATE, drop column, DELETE/UPDATE without WHERE) via Supabase MCP, psql or `supabase db push`; scripts that reach real people or live money; `eslint --suppress-all/--suppress-rule`; `gh variable set/delete` and `gh api` writes to Actions variables/commit statuses (auto-merge switch).
- settings.json also denies Edit/Write on `eslint-suppressions.json` and reading `.env*`.
- `.githooks/pre-commit` prunes lowered baseline counts for committed files (never fails); `.githooks/pre-push` has an author guard.

---

## 8. Recommended build shape (UI side)

1. Permission: add an href-less tab key, e.g. `{ key: "users-staff-activity", label: "Staff activity (Users & permissions tab)", group: "General", surface: "admin-panel", requires: ["users"] }` in lib/auth/permissions.ts. grants_all (Owner, Admin) get it automatically via `permissionsForRoleRow`; custom roles only when ticked in Roles (matches PRD view-edit "tab rows" and ADR 0055; avoids checking role names). Add it to `permissions.test.ts` privileged list. Alternative if the owner wants it locked to Owner/Admin with no tick box: gate on `ctx.grantsAll`, but that departs from "code checks Permissions" and the planned tab-row scheme.
2. page.tsx: `const canSeeActivity = hasPermission(ctx, "users-staff-activity")`; load activity only when `canSeeActivity` (and ideally only when `tab === "activity"`, else lazy on first open); pass `canSeeActivity` + `initialActivity` (null when not allowed).
3. tabs.ts: add `"activity"`; `parseUsersTab(value, { canSeeActivity })` falls back to `"members"` for anyone who cannot see it (also used inside `selectTab`).
4. users-client.tsx: conditionally render the trigger and `TabsContent value="activity"`; no new effects (count is 4 and capped). First-open fetch in `selectTab` (Customers pattern) or `useKeyedLoad` inside the tab.
5. New `staff-activity-tab.tsx` ("use client"): filters + summary + list; data refresh via a `"use server"` action in the same folder guarded with `assertAdmin("users-staff-activity")` → widen the users entry in `page-keys-by-route.test.ts` to `["users","users-staff-activity"]`.
6. Amend CONTEXT.md "Users & permissions" tab list; update `.claude/skills/preview/map.test.ts:89`.

### Layout sketch — desktop (≥ md)
```
Users & permissions (i)
[ Members | Staff profiles | Roles | Telegram | Staff activity ]
Which Staff profile measured or worked on each Result.
                                  [ 1 Dec 2026 – 21 Dec 2026 ]  [ All profiles      v ]
┌ Results ──┐ ┌ Measured by Staff ┐ ┌ by user ─┐ ┌ Nobody chosen ┐      (StatTile x4)
│ 128       │ │ 97                │ │ 24       │ │ 7             │
└───────────┘ └───────────────────┘ └──────────┘ └───────────────┘
┌ Card: By Staff profile ───────────────────────────────────────────────────┐
│ Staff profile      Login                 Measured  Other work  Last worked │
│ Amy                studio@mpillow.com          41          12  2d ago    > │
│ Ben                studio@mpillow.com          30           5  5d ago    > │
│ Sophie (archived)  sophie@mpillow.com          26           0  3 Nov     > │
└────────────────────────────────────────────────────────────────────────────┘
┌ Card: Results — Amy (41) ────────────────────────────────── [Clear] ───────┐
│ Result                      Channel     Status        Measured by  Date    │
│ Grace Tan                   In store    Done          Amy          18 Dec  │  row → /settings/results/<id>
│ grace@example.com           Studio A                  + Ben (assigned)     │
│ …                                                                          │
│                              [ Load more ]                                 │
└────────────────────────────────────────────────────────────────────────────┘
```
### Layout sketch — phone (< md)
```
Users & permissions (i)
[ Staff activity                v ]     ← strip collapsed to its menu button
Which Staff profile measured or worked on each Result.
[ Start date  |  End date ]             ← DateRangePicker, 44px halves
[ All profiles               v ]        ← Select (opens as a sheet)
┌ Results 128 ┐ ┌ By Staff 97 ┐         ← StatTile grid-cols-2
┌ by user 24 ─┐ ┌ Nobody 7 ───┐
MobileList ─────────────────────
│ Amy                          > │      ← tap = filter to this profile
│ studio@mpillow.com             │
│ 41 measured · 12 other · 2d ago│
│ Ben                          > │
│ …                              │
Results — Amy ──────────────────
│ Grace Tan                    > │      ← MobileListRow href=/settings/results/<id>
│ In store · Done · 18 Dec       │
│ Measured by Amy                │
[ Load more ]
```
