# Design: the redesigned Roles tab (Access + Staff work)

Users & permissions › **Roles**. Designer's spec, 2026-12-21. Read-only research of `/home/user/mp` at `fa056e7`; nothing in the repo was changed.
Companion mockup: `/tmp/claude-0/s/254673567399/scratchpad/design-roles-mockup.html` (sample data, dated as if it were 30 Jan 2027 so recorded work exists).

Owner decisions this builds on (2026-12-21): no new top-level tab; the Roles tab's layout is redesigned to hold role access *and* Staff work; Staff work is gated by `users-staff-work` (Owner/Admin automatically, grantable); every Staff action on a Result is recorded; the full View/Edit PRD is in scope. This design **replaces the UI of PRD slice 03** (`issues/03-roles-grid-view-edit.md`). Its logic (row model, `togglePermission` unchanged, subset rule) stays.

---

## 1. The layout, and why

### Chosen: master–detail with two axes, *scope* × *lens*

```
┌ Role rail (scope) ┐ ┌ Panel ─────────────────────────────────────────────┐
│ All roles          │ │ <scope header: "All roles" or the role>            │
│ Owner   🔒       1 │ │ Access   Staff work          ← lens (line tabs)    │
│ Admin   🔒       1 │ │ ────────────────────                               │
│ Manager ●        2 │ │ <body: depends on scope × lens>                    │
│ Fulfilment       1 │ │                                                    │
│ …                  │ │                                                    │
│ + New role         │ │                                                    │
└────────────────────┘ └────────────────────────────────────────────────────┘
```

| | **Access** | **Staff work** (only with `users-staff-work`) |
|---|---|---|
| **All roles** | *Compare*: roles side by side, View \| Edit per role (today's matrix, rebuilt) | Every login's Staff profiles and their work on Results |
| **One role** | *Editor*: that role's View \| Edit ticks, tab rows, "what this unlocks" | Only the logins that hold this role |

- The **rail** is always the same control: pick a scope. "All roles" sits on top.
- The **lens** is always the same control: what you are looking at. It keeps its value when the scope changes, so "Manager, then Fulfilment" stays on Staff work.
- A **profile drill** (Staff work → click Amy) replaces the panel body in place, with "← Staff work" to go back. The rail stays.
- When the viewer lacks `users-staff-work`, the lens strip is not rendered at all (no one-tab strip), and the panel is Access only. Nothing about Staff work reaches their browser.

Why this fits how the owner works:
- **Checking who did what is frequent; it is one click** (Staff work) from the tab, and the rail narrows it to a role with one more. The role is the natural grouping the owner asked for: logins → their role → the people on them.
- **Setting up roles is rare but risky.** One role at a time gets the full width for two ticks, indented tab rows and the "unlocks" line, which a 6-role × 2-column matrix cannot fit. A change summary before Save shows exactly what is granted.
- **The matrix is not lost.** "All roles × Access" *is* the compare view, so the first thing an Owner sees on the tab is still the grid they know, now with View | Edit.
- The page tab strip stays at four (Members, Staff profiles, Roles, Telegram), as the owner asked. `.claude/skills/preview/map.test.ts:89` stays green (see §8).

### Rejected

1. **Keep the matrix as the primary and only view, add Staff work under it or behind a toggle.** With View | Edit, 6 roles is 12 tick columns plus a label column with an unlocks line: wider than the content area at 1280px, and unreadable on a phone. Staff work has no natural home in a matrix: it is about people, not pages. The matrix survives as *Compare*.
2. **Two sub-tabs inside Roles ("Roles & access" | "Staff work") with no shared role context.** It is the rejected 5th tab one level down, and it throws away the one link the owner wants, Staff by role. The lens here is a view *of the selected scope*, not a separate page.
3. **Role detail in a Sheet (today's "Details" sheet) for editing access.** A sheet is too narrow for ~45 rows with two ticks and an unlocks line, and it hides the role list while you work.

### Breakpoints

| Width | Rail | Body |
|---|---|---|
| `lg` and up (≥1024px) | Left rail, `w-56`, sticky `top-4` | Panel `min-w-0 flex-1` |
| `md`–`lg` (768–1023px) | The rail becomes a scope `Select` at the top of the panel ("All roles", then roles) | Same as desktop |
| below `md` (phone) | List-first: "All roles × Access" **is** the role list (`MobileList`); tapping a role opens it with "← All roles" | Phone layouts in §3 |

---

## 2. States and wireframes (desktop)

Shell for every state below: `h1` "Users & permissions" + InfoTip, page tabs `[Members | Staff profiles | Roles | Telegram]`, then the Roles workspace. Only the workspace is drawn.

### 2.1 All roles × Access — Compare (the landing view)

```
┌ All roles ─────────┐ ┌──────────────────────────────────────────────────────────────────────────────┐
│▌All roles          │ │ All roles                                                                    │
│ 6 roles            │ │ 6 roles · 6 Members · 9 Staff profiles                                       │
│ Owner   🔒  1 Member│ │ Access   Staff work                                                          │
│ Admin   🔒  1 Member│ │ ──────                                                                       │
│ Manager     2      │ │ Compare what each role can open and change.  (i)                             │
│ Fulfilment  1      │ │ [Roles shown: Manager, Fulfilment, Marketing, Viewer ▾]  [◯ Only differences] │
│ Marketing   1      │ │ Owner and Admin are built in and have every page. Show them                  │
│ Viewer      0      │ │ ┌──────────────────────────────┬─────────┬──────────┬─────────┬─────────┐    │
│                    │ │ │                              │ Manager │Fulfilment│Marketing│ Viewer  │    │
│ [+ New role]       │ │ │                              │2 Members│ 1 Member │1 Member │0 Members│    │
└────────────────────┘ │ │ Page                         │View Edit│View Edit │View Edit│View Edit│    │
                       │ ├ GENERAL ─────────────────────┼─────────┼──────────┼─────────┼─────────┤    │
                       │ │ API configs                  │ ☐   ☐  │ ☐   ☐   │ ☐   ☐  │ ☐   ☐  │    │
                       │ │ API keys, the Claude key…    │         │          │         │         │    │
                       │ │ Users & permissions          │ ☐   ☐  │ ☐   ☐   │ ☐   ☐  │ ☐   ☐  │    │
                       │ │ │ Roles                      │ ☐   ☐  │ …                             │    │
                       │ │ │ │ Staff work         New   │ ☐       │ (View only: no Edit cell)     │    │
                       │ │ Documentation                │ ☐       │                               │    │
                       │ ├ CRM ─────────────────────────┤                                         │    │
                       │ │ Orders                       │ ☑   ☑  │ ☑   ☑   │ ☐   ☐  │ ☑   ☐  │    │
                       │ │ │ Refund money               │     ☑  │      ☐   │     ☐  │     ☐  │ ← edit-only
                       │ │ …                                                                     │    │
                       │ ├ TELEGRAM ────────────────────┼ Allowed ┼ Allowed  ┼ …                │    │
                       │ │ Reply to Google reviews      │   ☐     │   ☐      │                  │    │
                       │ └──────────────────────────────┴─────────┴──────────┴─────────┴─────────┘    │
                       │ ┌ sticky ──────────────────────────────────────────────────────────────────┐ │
                       │ │ Unsaved: Manager (3), Viewer (1)        [Discard all]  [Save 2 roles]    │ │
                       │ └──────────────────────────────────────────────────────────────────────────┘ │
                       └──────────────────────────────────────────────────────────────────────────────┘
```
- **Roles shown** is a `DropdownMenu` with `DropdownMenuCheckboxItem`s; default = every custom role. "Show them" adds Owner and Admin as locked columns.
- **Only differences** (`Switch`) hides rows where every shown role has the same View and Edit, and hides a group with no rows left.
- Column header role names are buttons: they open that role (scope = role, lens stays Access).
- Cells are editable here too (same drafts as the editor, see §5), so the cross-role "give Orders to two roles" job still works. The label column is sticky left (`stickyFirstColumnCellClassName`) and the table scrolls sideways inside `min-w-0 overflow-x-auto rounded-xl border` when many roles are shown.
- The unlocks line is clamped to one line here (`line-clamp-1`); the editor shows it in full.

### 2.2 One role × Access — the editor (custom role, dirty)

```
┌ rail ┐ ┌────────────────────────────────────────────────────────────────────────────┐
│ …    │ │ Manager                                          [Edit details]  [⋯]       │
│▌Manager● │ Runs the studio day to day.                                              │
│ …    │ │ [👥 2 Members ▾] · 2 Staff profiles                                         │
│      │ │ Access   Staff work                                                         │
│      │ │ ──────                                                                      │
│      │ │ View opens a page. Edit lets them change it. Edit takes effect page by page.(i)│
│      │ │ ┌──────────────────────────────────────────────────────┬──────┬──────┐      │
│      │ │ │ Page                                                 │ View │ Edit │      │
│      │ │ ├ GENERAL ─────────────────────────────────────────────┼──────┼──────┤      │
│      │ │ │ API configs                                          │  ☐   │  ☐   │      │
│      │ │ │ API keys, the Claude key and AI writing settings     │      │      │      │
│      │ │ │ Users & permissions                                  │  ☐   │  ☐   │      │
│      │ │ │ Every login, its role and the Staff profiles under it│      │      │      │
│      │ │ │ │ Roles                                              │  ☐   │  ☐   │      │
│      │ │ │ │ What each role can open and change                 │      │      │      │
│      │ │ │ │ │ Staff work                                 New   │  ☐   │      │      │
│      │ │ │ │ │ Which Staff profiles worked on which Results…    │      │      │      │
│      │ │ ├ CRM ─────────────────────────────────────────────────┼──────┼──────┤      │
│      │ │ ▌ Orders                                     Changed   │  ☑   │  ☑   │  ← amber bar + text
│      │ │ │ Orders, payments and delivery addresses              │      │      │      │
│      │ │ ▌ │ Refund money                             Changed   │      │  ☑   │      │
│      │ │ │ │ Send money back to a customer's card               │      │      │      │
│      │ │ ├ STORE ───────────────────────────────────────────────┤      │      │      │
│      │ │ │ Products                                             │  ☑   │  ☑   │      │
│      │ │ │ │ Categories                                         │  ✓·  │  ☑   │  ← View "comes with Products"
│      │ │ …                                                                           │
│      │ │ ┌ sticky ─────────────────────────────────────────────────────────────────┐ │
│      │ │ │ 3 changes to Manager  [Review ▴]              [Discard]  [Save Manager] │ │
│      │ │ │  Adds Orders: make changes                                              │ │
│      │ │ │  Adds Orders › Refund money                                             │ │
│      │ │ │  Removes Analytics                                                      │ │
│      │ │ └─────────────────────────────────────────────────────────────────────────┘ │
└──────┘ └────────────────────────────────────────────────────────────────────────────┘
toast (sonner, bottom-right): "Also turned on Orders: make changes — Orders › Refund money uses it."
```
- `[⋯]` is a `DropdownMenu` with **Delete role…**; disabled with its reason as the item's description when `canDeleteRole` refuses.
- `[👥 2 Members ▾]` is a `Popover`: "Members with Manager", the emails, "Open Members" (switches the page tab, as `onShowMembers` does today). With nobody: "Nobody holds Manager yet."

### 2.3 Built-in role (Owner / Admin)

```
│ Owner  [🔒 Built in]                                                                 │
│ Every page, including ones added later. The only role that can grant Owner.          │
│ [👥 1 Member ▾] · 1 Staff profile                                                     │
│ Access   Staff work                                                                   │
│ ┌──────────────────────────────────────────────────────────────────────────────────┐ │
│ │ 🔒 Owner is built in and always has every page, including ones added later.      │ │
│ │    Nothing here can be changed.                                                  │ │
│ └──────────────────────────────────────────────────────────────────────────────────┘ │
│ Page                                                       View   Edit                │
│ API configs …                                              🔒✓    🔒✓   (locked marks) │
```
No Edit details, no ⋯ menu, no save bar. Rows stay visible so the unlocks lines can be read.

### 2.4 Read-only (viewer has `users-roles` but not `users-roles-edit`)

```
│ Manager                                                                               │
│ Runs the studio day to day.                                                           │
│ ┌──────────────────────────────────────────────────────────────────────────────────┐ │
│ │ You can see what each role can do, but not change it.                            │ │
│ └──────────────────────────────────────────────────────────────────────────────────┘ │
│ Orders                                                     ✓      ✓                   │
│ │ Refund money                                                    —                   │
```
- Ticks render as **marks** (✓ / —), not disabled checkboxes, so they read as facts rather than broken controls.
- No "New role", no "Edit details", no ⋯, no save bar. Compare is read-only marks too.
- The lens strip still shows Staff work if the viewer holds `users-staff-work` (it requires `users-roles` View, not Edit).

### 2.5 Subset rule (viewer can edit roles but lacks some pages)

Two cases, both from `lib/auth/role-policy.ts` unchanged:
- **The role holds pages the viewer lacks** (`canEditRole` refuses): the whole editor is read-only marks with a banner carrying the policy text verbatim: "You can't edit a role with pages you don't have: Costings, Returns › Refund money, Audit log."
- **The role is editable, but some rows are not the viewer's to give**: that cell is a disabled checkbox with a small lock button beside the label; the lock is an `InfoTip` (tap works on phones): "Your role doesn't have this page." A line above the table says: "You can only give what your own role has. 14 rows are locked." (count of rows with any locked cell).

### 2.6 All roles × Staff work — summary

```
│ All roles                                                                                       │
│ 6 roles · 6 Members · 9 Staff profiles                                                          │
│ Access   Staff work                                                                             │
│          ──────────                                                                             │
│ Which Staff profiles worked on which Results, and what they did.  (i)                          │
│ (Last 7 days) (●Last 30 days) (Last 90 days)                       [📅  1 Jan  to  30 Jan]      │
│ ┌ Results worked on ┐ ┌ Measured by Staff ─┐ ┌ Built ───────────┐ ┌ Nobody chosen ──┐           │
│ │ 61                │ │ 38                 │ │ 44               │ │ 4               │           │
│ │ by 7 Staff profiles│ │ 12 by the customer │ │ build saved      │ │ not credited    │          │
│ └───────────────────┘ └────────────────────┘ └──────────────────┘ └─────────────────┘           │
│ ┌──────────────────────────────────────────────────────────────────────────────────────────┐    │
│ │ Staff profile           Results  Measured  Built  Payment  Other   Latest                 │    │
│ ├ studio@example.com  [Fulfilment]  Shared login · 3 profiles ─────────────────────────────┤    │
│ │ Amy                          24        17     12        9      2   2h ago             ›   │    │
│ │ Ben                          19         9     14        6      —   Yesterday          ›   │    │
│ │ Chloe                         7         7      —        1      —   26 Jan             ›   │    │
│ │ Dana  [Archived]              —         —      —        —      —   —                      │    │  (only if it has work)
│ │ Nobody chosen (i)             4         2      1        1      —   21 Jan             ›   │    │  muted italic
│ ├ priya@example.com  [Manager]  Personal login ────────────────────────────────────────────┤    │
│ │ Priya                        16         6     11        8      3   Today              ›   │    │
│ ├ leon@example.com  [Marketing]  Personal login ───────────────────────────────────────────┤    │
│ │ Leon                          —         —      —        —      —   —                      │    │  muted: no work
│ └──────────────────────────────────────────────────────────────────────────────────────────┘    │
```
- When the range starts before the release: an info callout above the tiles: "Staff work is recorded from 23 Dec 2026. Results before then only show who measured them, from Measured by."
- Logins sorted by most Results; profiles within a login by most Results; "Nobody chosen" last. A whole row is clickable (mouse) and the profile name is the real button (keyboard).
- With a role selected in the rail, the header is the role's and only its logins show; the tiles are for that scope.

### 2.7 A profile's Results (drill)

```
│ ← Staff work                                                                                    │
│ Amy                                                                [📅  1 Jan  to  30 Jan]      │
│ studio@example.com · Fulfilment · Shared login                                                  │
│ (●All work 24) (Measured 17) (Built 12) (Payment 9) (Other 2)                                   │
│ ┌──────────────────────────────────────────────────────────────────────────────────────────┐    │
│ │ Customer                   What Amy did                               Status       Latest  │    │
│ │ Grace Tan                  Measured · Sent to the build team ·       Waiting on   2h ago ⌄ › │
│ │ grace.tan@example.com      Requested payment                          customer              │    │
│ │   ┌ times ───────────────────────────────────────────────────────┐                         │    │
│ │   │ 30 Jan, 14:02  Requested payment                             │                         │    │
│ │   │ 29 Jan, 16:40  Sent to the build team                        │                         │    │
│ │   │ 29 Jan, 16:31  Measured                                      │                         │    │
│ │   └───────────────────────────────────────────────────────────────┘                        │    │
│ │ Marcus Lim  [Paired build] Saved the build ×2 · Saved the fillings   To do        Yesterday⌄ › │
│ │ marcus.lim@example.com                                                                      │    │
│ │ …                                                                                          │    │
│ │                         Showing 10 of 24      [Load more]                                  │    │
│ └──────────────────────────────────────────────────────────────────────────────────────────┘    │
```
- `⌄` toggles the times sub-row (a separate button). `›` and the customer name are a `Link` to `/settings/results/<id>` (localised with `withLocale`). The two are siblings, never nested.
- Chips filter the list by kind and show that kind's count; the active chip uses the Audit log chip style (`border-primary bg-primary/10 text-primary`).
- A Result made before the release shows only "Measured", and its times row reads "Measured · from Measured by on the Result (no time was kept, so this is the Result's date)".
- A deleted Result: no link, "Result deleted" in place of the customer (its delete row holds no name and snapshots are not read), status "Deleted", muted. A Paired build whose anchor was deleted shows the surviving Mbolster's customer instead, still with no link, chip "Paired build" (slice 02 review). A never-submitted Draft says "Draft".
- "Nobody chosen" drill: heading "Nobody chosen on studio@example.com", sub-line "Work done while nobody had picked who they were. Ask the team to pick their name under Working as when they start."

### 2.8 Empty and error states

| Where | Copy | Action |
|---|---|---|
| Staff work, no work in range | "No Staff worked on Results between 1 Jun and 14 Jun 2026." | `[Show the last 90 days]` |
| Staff work, role with no logins | "Nobody holds Viewer yet." | `[Open Members]` |
| Staff work, no Staff profiles anywhere | "No Staff profiles yet. Add the people who work under each login first." | `[Open Staff profiles]` |
| Drill, kind filter empty | "Amy didn't build any Results in these dates." (`measure`/`build`/`take payment for`/`do anything else on`) | `[Show all work]` |
| Drill, nothing at all | "Amy didn't work on any Results in these dates." | none |
| Load failed | "Couldn't load Staff work." | `[Try again]` |
| Compare, Only differences with none | "These roles have the same access." | `[Show every row]` |

All use `EmptyState` (dashed box). The load error uses the same box with the destructive-free muted tone the Analytics `CouldNotLoad` uses.

---

## 3. Phone (below `md`)

Shell: `h1`, the page tab strip (four triggers; it collapses to its menu button "Roles ▾" when it does not fit, by design), the app dock at the bottom. All rows ≥ 44px (`min-h-11`/`min-h-14`), `active:bg-press` on every tappable thing, no `hover:` on phones.

### 3.1 All roles × Access = the role list

```
┌─────────────────────────────────┐
│ Users & permissions (i)          │
│ [ Roles                       ▾ ]│
│ All roles            [+ New role]│
│ 6 roles · 6 Members              │
│ Access   Staff work              │
│ ──────                           │
│ ┌──────────────────────────────┐ │
│ │ 🔒 Owner                    › │ │
│ │ Built in · every page        │ │
│ │ 1 Member                     │ │
│ ├──────────────────────────────┤ │
│ │ Manager           Unsaved ● › │ │
│ │ Opens 27 pages, changes 22   │ │
│ │ 2 Members                    │ │
│ ├──────────────────────────────┤ │
│ │ Viewer                      › │ │
│ │ Opens 3 pages, changes 0     │ │
│ │ Nobody holds it              │ │
│ └──────────────────────────────┘ │
│ [ Compare two roles ]            │
└─────────────────────────────────┘
```
`MobileList` + `MobileListRow onClick`. "Opens N pages, changes M" counts View rows on and Edit ticks on.

### 3.2 One role × Access (editor)

```
┌─────────────────────────────────┐
│ ← All roles                      │
│ Manager                     [⋯]  │  ⋯ = Edit details / Delete role (sheet menu)
│ Runs the studio day to day.      │
│ 👥 2 Members ▾ · 2 Staff profiles│
│ Access   Staff work              │
│ ──────                           │
│ View opens a page. Edit lets     │
│ them change it.              (i) │
│ ┌ GENERAL ──────── View  Edit ─┐ │  column labels sticky at the top of each group card
│ │ API configs       (○)  (○)   │ │  Switch, 44px hit area
│ │ API keys, the Claude key…    │ │
│ │ Users & permissions (○) (○)  │ │
│ │ ┊ Roles           (○)  (○)   │ │  indented with a left guide line
│ │ ┊ ┊ Staff work  New (○)      │ │  View-only: no Edit switch
│ └──────────────────────────────┘ │
│ ┌ CRM ─────────── View  Edit ──┐ │
│ │ Orders           (●)  (●)    │ │
│ │ ┊ Refund money        (●)    │ │  edit-only: switch under Edit only
│ └──────────────────────────────┘ │
│ ┌ sticky above the dock ───────┐ │
│ │ 3 changes · Review           │ │
│ │ [Discard]      [Save Manager]│ │
│ └──────────────────────────────┘ │
└─────────────────────────────────┘
```
The save bar uses today's position: `sticky bottom-[calc(4rem+var(--safe-bottom))]`. Telegram rows show one switch under a group header "Allowed". Locked rows show the lock button that opens the reason (InfoTip), never a hover-only `title`.

### 3.3 Built-in and read-only on the phone

Same banners as desktop at the top. Switches become marks: "View ✓   Edit —" right-aligned, `text-sm`.

### 3.4 Compare two roles (phone)

```
│ ← All roles                      │
│ Compare two roles                │
│ [Manager ▾]  [Fulfilment ▾]       │  two Selects (open as sheets on phones)
│ [◯ Only differences]             │
│ ┌ CRM ──── Manager  Fulfilment ┐ │
│ │ Orders     ✓ ✓       ✓ ✓     │ │  marks: View Edit
│ │ ┊ Refund money ✓      —      │ │
│ │ Costings   ✓ —       — —     │ │
│ └──────────────────────────────┘ │
│ [Edit Manager]  [Edit Fulfilment]│
```
Read-only on phones; editing is the per-role editor.

### 3.5 Staff work (phone)

```
│ All roles                        │
│ Access   Staff work              │
│          ──────────              │
│ [All roles                    ▾] │  scope Select (same state as the rail)
│ [📅  1 Jan      to      30 Jan ] │  DateRangePicker, full width, 44px halves
│ (Last 7 days)(●Last 30)(Last 90) │  chips wrap
│ ┌ Results 61 ┐ ┌ Measured 38 ──┐ │  StatTile grid-cols-2
│ ┌ Built 44 ──┐ ┌ Nobody chosen 4┐│
│ studio@example.com · Fulfilment  │  section header (text-xs muted, uppercase-free)
│ Shared login · 3 profiles        │
│ ┌──────────────────────────────┐ │
│ │ Amy                        › │ │  MobileListRow onClick → drill
│ │ 24 Results · 2h ago          │ │
│ │ Measured 17 · Built 12 ·     │ │
│ │ Payment 9 · Other 2          │ │
│ │ Nobody chosen              › │ │
│ │ 4 Results · 21 Jan           │ │
│ └──────────────────────────────┘ │
```

### 3.6 Profile drill (phone)

```
│ ← Staff work                     │
│ Amy                              │
│ studio@example.com · Fulfilment  │
│ [📅  1 Jan  to  30 Jan]           │
│ (●All 24)(Measured 17)(Built 12) │
│ (Payment 9)(Other 2)             │
│ ┌──────────────────────────────┐ │
│ │ ▸ Grace Tan                  │ │  <details>: summary row, min-h-14
│ │   grace.tan@example.com      │ │
│ │   Measured · Sent to the     │ │
│ │   build team · Requested pay…│ │
│ │   Waiting on customer · 2h   │ │
│ │ ▾ (open)                     │ │
│ │   30 Jan, 14:02 Requested…   │ │
│ │   29 Jan, 16:40 Sent to…     │ │
│ │   [Open Result]              │ │  Button asChild Link, 44px
│ └──────────────────────────────┘ │
│ Showing 10 of 24  [Load more]    │
```
Expandable rows follow the Audit log phone pattern (`<details>` inside `MobileList`).

---

## 4. Component tree and files

Flat files in `app/[lang]/settings/users/` (the folder is flat today; a subfolder would read as a route segment). Every `*.tsx` here is `"use client"` unless marked.

```
page.tsx (server)                       parse ?tab ?role ?show ?profile ?from ?to ?kind; compute canEditRoles,
                                        canSeeStaffWork; load initial Staff work only when allowed and asked
└ UsersClient (users-client.tsx)        passes `rolesProps` through; page tabs unchanged (4)
  └ RolesTab (roles-tab.tsx)            the workspace shell: scope + lens state, URL sync, drafts, dialogs
    ├ RolesRail (roles-rail.tsx)        lg+: nav list; md–lg: scope Select; phone: not rendered
    ├ RolesScopeHeader (roles-header.tsx)  "All roles" or role: badges, description, Members popover,
    │                                   Edit details, ⋯ Delete; phone "← All roles"
    ├ lens: Tabs variant="line" (in roles-tab.tsx, triggers mapped from an array, see §8)
    ├ Access lens
    │ ├ RolesCompare (roles-compare.tsx)        desktop matrix; phone list (3.1) and two-role compare (3.4)
    │ ├ RoleAccessEditor (roles-editor.tsx)     desktop table; phone group cards with Switches
    │ ├ AccessCell (roles-cell.tsx)             one cell: checkbox | locked | mark | follows | none
    │ └ RolesSaveBar (roles-save-bar.tsx)       change count, Review list, Discard, Save
    ├ Staff work lens (only when canSeeStaffWork)
    │ ├ StaffWorkPanel (staff-work-panel.tsx)   range presets + DateRangePicker, tiles, grouped table / MobileList
    │ └ StaffWorkProfile (staff-work-profile.tsx) drill: chips, Results table / <details> rows, Load more
    └ dialogs (roles-dialogs.tsx)        CreateRoleDialog (moved), RoleDetailsDialog (name/description),
                                        DeleteRoleDialog (replaces window.confirm)
staff-work-actions.ts ("use server")    loadStaffWork, loadStaffWorkResults; assertAdmin("users-staff-work")
tabs.ts                                 + parseRolesView(searchParams, { canSeeStaffWork, roleIds })

lib/auth/access-rows.ts (pure)          catalog → AccessGroup[] (row model), rowChanges(before, after)
lib/staff/work.ts (server)              the loader behind the actions (data slice, not UI)
lib/staff/work-kinds.ts (pure)          audit action → { kind, label }; kind labels; used by loader and UI
```

Building blocks reused (all exist): `Tabs/TabsList/TabsTrigger/TabsContent` (`variant="line"` for the lens), `Table*` + `table-sticky.ts`, `Checkbox`, `Switch`, `Select` (+`SelectGroupLabel`), `DropdownMenu` (+`DropdownMenuCheckboxItem`), `Popover`, `Dialog`, `Button`, `Badge`, `InfoTip`, `Skeleton`, `DateRangePicker`, `EmptyState`, `MobileList/MobileListRow`, `StatTile`, `formatAdminDate`/`formatAdminDateTime`/`formatAdminRelative`, `withLocale`, `BUCKET_LABELS`. No new UI primitive.

---

## 5. Interaction rules

**Scope and lens**
1. Rail click / scope Select / phone list row sets `scope`. The lens keeps its value. The drill closes.
2. Lens click sets `lens`. First time Staff work opens without data, the click handler calls `loadStaffWork` (no effect).
3. URL mirrors state with `history.replaceState`, like `selectTab` today: `?tab=roles&role=<roleId|all>&show=work&profile=<memberId>.<profileId|none>&from=YYYY-MM-DD&to=YYYY-MM-DD&kind=built`. `show` is omitted for Access; `role` omitted for all. A `show=work` the viewer cannot see falls back to Access on the server and the client. An unknown role id falls back to all.
4. Default on open: `role=all`, Access. (Owner decision 1 below.)

**Ticks** (Access)
5. Each tick calls `togglePermission(current, key, on)` unchanged. A note → `toast.info(note)`; a refusal → `toast.error(reason)`. The cascaded rows flash the "Changed" marker so the eye finds them.
6. Ticking **Edit** ticks View (via `requires`). Unticking **View** unticks Edit and every indented row under it. Unticking **Results** unticks **Staff work** (it requires Results), with the note "Also turned off Users & permissions › Roles › Staff work — it needs Results."
7. Cell kinds: `checkbox` (interactive) · `locked` (built-in: checked, disabled, "Built in: always every page") · `denied` (subset: disabled + lock InfoTip "Your role doesn't have this page.") · `mark` (read-only viewer or uneditable role: ✓ / —) · `follows` (Categories View: a muted ✓ or —, "Comes with Products") · `none` (no control: View cell of an edit-only row, Edit cell of a View-only row).
8. **Drafts** are per role (`Record<roleId, Set<Permission>>`, as today) and shared by the editor and Compare: a change in one shows in the other. Switching scope keeps drafts; the rail and phone list show "Unsaved". A changed row gets a 2px amber left bar plus the word "Changed" (colour is never the only signal).
9. **Save** (editor): one `PATCH /api/admin/roles/:id` with the whole set (unchanged API). Success: replace the role, clear its draft, `toast.success("Manager saved")`. Failure: keep the draft, `toast.error(server error ?? "Couldn't save Manager.")`.
10. **Save N roles** (Compare): one PATCH per dirty role, sequentially; one summary toast ("Manager and Viewer saved" / "Manager saved. Couldn't save Viewer: <reason>"). Failed roles stay dirty.
11. **Review** in the save bar lists `rowChanges(saved, draft)`: "Adds <full label>" / "Removes <full label>", Edit keys read "<Page>: make changes".
12. **Discard** clears that role's draft (Compare: all drafts). No confirm.
13. Leaving the page with drafts loses them, as today (no `beforeunload`; it would need an effect).

**Role admin**
14. "New role" (rail foot, phone list header; hidden without `users-roles-edit`): dialog as today, copy updated. On create, select the new role in Access and toast "Packing created. Tick the pages it needs."
15. "Edit details": `Dialog` with Name and Description (the old Sheet is retired). Disabled for built-in roles.
16. "Delete role…" in ⋯: `Dialog` confirm; when `canDeleteRole` refuses, the item is disabled and shows the refusal text. On delete, scope returns to All roles.

**Staff work**
17. Range presets (chips) and `DateRangePicker` call `loadStaffWork` from the handler; a request counter ref drops stale answers (the `followups-tab.tsx` pattern). While loading, the last data stays on screen at `opacity-60` with `aria-busy`.
18. Scope change on Staff work reloads with the new `roleId`.
19. Clicking a profile row opens the drill and calls `loadStaffWorkResults({ … cursor: null })`; focus moves to the drill heading (`tabIndex={-1}`, focused in the handler via `requestAnimationFrame`). "← Staff work" returns and focuses the row's name button.
20. Kind chips reload the first page with `kind`. "Load more" appends with the returned `nextCursor`. Page size 25 (the mockup uses 10).
21. Counts are Results, not actions: a Result counts once per kind per profile, however many times it was saved. A Paired build counts once and shows a "Paired build" chip; a Reorder's cloned Measured by is not counted as Measured (owner decision 2).

---

## 6. Data each panel needs

### Server page (`page.tsx`) → client props

```ts
type RolesTabProps = {
  actor: PolicyActor;                    // as today
  roles: RoleRow[];                      // with memberCount (as today)
  members: MemberRow[];
  profiles: StaffProfile[];              // already loaded for Staff profiles; gives "N Staff profiles" per role
  canEditRoles: boolean;                 // hasPermission(ctx, "users-roles-edit")
  canSeeStaffWork: boolean;              // hasPermission(ctx, "users-staff-work")
  initialView: RolesView;                // parseRolesView(searchParams, …)
  initialStaffWork?: StaffWorkSummary | StaffWorkResultsPage | null;
  // undefined = not requested; null = load failed. NEVER set unless canSeeStaffWork.
};

type RolesView = {
  scope: "all" | string;                 // role id
  lens: "access" | "work";               // "work" only if canSeeStaffWork
  profile: { memberId: string; profileId: string | null } | null;
  range: { from: string; to: string };   // yyyy-MM-dd, Asia/Singapore; default last 30 days
  kind: StaffWorkKind | "all";
};
```
The server loads Staff work only when `canSeeStaffWork && tab === "roles" && lens === "work"`; otherwise the client loads it in the lens click handler. Until slice 04 hides the Roles tab behind `users-roles`, `canEditRoles` is `hasPermission(ctx, "users")`.

### Row model (`lib/auth/access-rows.ts`, pure, unit-tested)

> **Decided after slice 01 (2026-12-21), supersedes this subsection and the matching parts of §4 and §9:** there are no `under` / `editOf` catalog fields, no full-path catalog labels (only the two refund keys say which page: "Refund money (Orders page)" / "(Returns page)") and no `lib/auth/access-rows.ts`. The row model is `permissionRows()` in `lib/auth/page-tabs.ts` (ADR 0073), which already returns View/Edit cells, indented tab rows, edit-only Refund money rows with the short label, and Staff work at depth 2 under Roles. Slice 03a renders it and adds only what the screen needs on top (e.g. `rowChanges`, the "New" badge) next to the component, not in the catalog.

```ts
type AccessCellKey = { key: Permission } | { follows: Permission } | null;
type AccessRow = {
  id: Permission;                  // the row's own key (View key, or the edit-only key)
  depth: 0 | 1 | 2;
  label: string;                   // short: "Roles", "Refund money"
  fullLabel: string;               // catalog label, used in toasts, Review and aria-labels
  unlocks: string;
  view: AccessCellKey;             // null on edit-only rows
  edit: AccessCellKey;             // null on View-only rows
  single?: boolean;                // Telegram: one "Allowed" tick
  isNew?: boolean;                 // shows a "New" badge for one release (Staff work)
};
type AccessGroup = { group: PermissionGroup; rows: AccessRow[] };
export function accessGroups(): AccessGroup[];
export function rowChanges(before: ReadonlySet<Permission>, after: ReadonlySet<Permission>): { added: Permission[]; removed: Permission[] };
```
It needs two catalog facts slice 01 must add (inferring them from `requires` is ambiguous, research B §6.1): **`under`** (the row a key is indented under) and **`editOf`** (for `-edit` keys: whose Edit cell it is). Proposed: `customers-edit.editOf = "customers"`, `orders-refund.under = "orders"`, `categories.under = "products"` with View following Products, `users-staff-work.under = "users-roles"`. Catalog `label` becomes the full path ("Users & permissions › Roles", "Orders › Refund money") so `togglePermission`'s notes read well; the grid shows the short label.

Rows today (with the PRD and this feature): General: API configs, Appointments, Users & permissions › **Roles** › **Staff work** (View only), Documentation (View only). CRM: Customers › Fittings (edit-only) › Import (edit-only), Results, Orders › Refund money (edit-only), Returns / RMA › Refund money (edit-only), Email campaigns › Send (edit-only), Email templates. Inventory: Inventory, Costings. Store: Products › Categories (View follows), Configure, Rules Engine, Discounts, Shipping › Couriers. Landing site: Page Builder, Partners, Partner applications, Partner commissions, Blogs, FAQ, Forms, Media. Insights: Analytics, Audit log (View only). Company: Agents, Assets. Telegram: four single ticks.

### Staff work (server action returns; `lib/staff/work.ts` types)

```ts
type StaffWorkKind = "measured" | "built" | "payment" | "other";

type StaffWorkSummary = {
  range: { from: string; to: string };
  recordedSince: string;                       // release date, yyyy-MM-dd (a constant)
  totals: {
    results: number;                           // distinct Results with any Staff action in range
    profilesActive: number;
    measuredByStaff: number;
    measuredByCustomer: number;                // "by user", for the tile hint
    built: number;
    nobodyChosen: number;
  };
  logins: Array<{
    memberId: string;
    email: string;
    roleId: string;
    roleName: string;
    shared: boolean;                           // ≥ 2 live profiles
    deactivated: boolean;
    profiles: Array<{
      profileId: string | null;                // null = "Nobody chosen" (shared) / "No Staff profile"
      name: string;
      archived: boolean;
      results: number;
      counts: Record<StaffWorkKind, number>;
      latestAt: string | null;                 // ISO, within range
    }>;
  }>;
};

type StaffWorkResultsPage = {
  who: { memberId: string; profileId: string | null; name: string; email: string; roleName: string; shared: boolean; archived: boolean };
  range: { from: string; to: string };
  counts: Record<StaffWorkKind | "all", number>;
  rows: Array<{
    resultId: string;
    exists: boolean;                           // false once deleted: no link
    customerName: string | null;               // "No name yet" when null
    customerEmail: string | null;
    paired: boolean;
    reorder: boolean;
    status: string;                            // BUCKET_LABELS value or "Archived" / "Deleted" / "Draft"
    kinds: StaffWorkKind[];
    actions: Array<{ label: string; at: string; fromMeasuredBy?: true }>;   // newest first
    latestAt: string;
  }>;
  total: number;
  nextCursor: string | null;                   // keyset on (latestAt, resultId)
};
```
Actions (`staff-work-actions.ts`, `"use server"`): both call `await assertAdmin("users-staff-work")` first, validate `isYmd` dates (range ≤ 366 days), and validate `scope` is `"all"` or a role id. `page-keys-by-route.test.ts:57` must widen the Users row to `["users", "users-roles", "users-roles-edit", "users-staff-work"]`.

Action labels and kinds (`lib/staff/work-kinds.ts`):

| Kind | Labels shown |
|---|---|
| Measured | Measured · Changed Measured by |
| Built | Saved the build · Saved the fillings · Reconfigured · Finished for the customer |
| Payment | Requested payment · Sent a card request · Pay: sent the payment link · Pay in-store: made the Order · Recorded paid in-store · Marked paid |
| Other | Sent to the build team · Edited the measurements · Changed the location · Linked a customer · Unlinked the customer · Linked an Order · Unlinked the Order · Made it for an Order · Finished its Order · Cancelled · Cancelled the unpaid Order · Archived · Unarchived · Deleted · Sent the Assist link |

Kinds follow CONTEXT "Kind of work" (2026-12-21, staff-work slice 02): the vocabulary in `lib/results/staff-work-vocabulary.ts` is the one source, and `work-kinds.ts` adds only labels.

---

## 7. Exact UI copy

**Workspace**
- Rail: "All roles" / sub "{n} roles". Role item: "{name}", "{n} Member" / "{n} Members", hidden "Built in" on the lock, visible "Unsaved" chip. Foot button: "New role".
- All roles header: `h2` "All roles"; sub "{r} roles · {m} Members · {p} Staff profiles".
- Role header: `h2` "{name}"; badge "Built in" (lock icon); description, or for a custom role with none: "No description yet." (muted) and, when editable, an "Add one" link-button opening Edit details. Members button "{n} Members"; popover title "Members with {name}", empty "Nobody holds {name} yet.", link "Open Members". "{p} Staff profiles" (plain text).
- Buttons: "Edit details", ⋯ aria-label "More for {name}", item "Delete role…".
- Lens: "Access", "Staff work". Phone back: "All roles".

**Access**
- Editor intro: "View opens a page. Edit lets them change it." + while page slices are landing: " Edit takes effect page by page." InfoTip "About access": "Members get exactly the pages their role has. Ticking Edit ticks View. Unticking View unticks Edit and the rows under it. New pages are off for custom roles until you turn them on."
- Compare intro: "Compare what each role can open and change." Controls: "Roles shown: {names}" (DropdownMenu label "Roles shown"), Switch "Only differences". Note: "Owner and Admin are built in and have every page." + "Show them" / "Hide them".
- Column heads: "Page", "View", "Edit"; Telegram group: "Allowed". Badge on Staff work row: "New".
- Phone list line: "Opens {v} pages, changes {e}" / "Built in · every page"; "Nobody holds it" for 0 Members. Button "Compare two roles". Phone compare title "Compare two roles"; buttons "Edit {name}".
- Banners: built-in "{name} is built in and always has every page, including ones added later. Nothing here can be changed." · read-only "You can see what each role can do, but not change it." · role beyond viewer: the policy error verbatim ("You can't edit a role with pages you don't have: …") · partial: "You can only give what your own role has. {n} rows are locked."
- Cell reasons: "Built in: always every page" · "Your role doesn't have this page." · "Comes with Products."
- Save bar: "{n} change to {role}" / "{n} changes to {role}"; "Review" / "Hide"; "Discard"; "Save {role}". Review items: "Adds {full label}", "Removes {full label}". Compare: "Unsaved: {Role} ({n}), {Role} ({n})", "Discard all", "Save {n} roles" (1: "Save {role}").
- Toasts: "{role} saved" · "Couldn't save {role}." (or the server's error) · "{a} and {b} saved" · "{a} saved. Couldn't save {b}: {reason}" · "{name} created. Tick the pages it needs." · "{name} deleted" · `togglePermission` notes and refusals unchanged.
- New role dialog: "New role" / "Starts with no pages unless you copy another role. Tick pages after." / "Name", "Description", "Start from": "No pages", "{role}'s pages" / "Cancel", "Create role".
- Edit details dialog: "{name} details" / "Name", "Description" / "Cancel", "Save".
- Delete dialog: "Delete {name}?" / "Nobody holds it, so no one loses access. This can't be undone." / "Cancel", "Delete role". Disabled reasons: `canDeleteRole` text verbatim.

**Staff work**
- Intro: "Which Staff profiles worked on which Results, and what they did." InfoTip "How Staff work is counted": "Each number is Results, not clicks: saving the same build three times counts once. Measured is who did the customisation: the Staff profile in the Result's Measured by, which Owners and Admins can change on the Result. Built is saving the build or fillings, reconfiguring and finishing for the customer. Payment is requesting payment, card requests, Pay, Pay in-store and marking paid. Other is everything else: sending to the build team, editing measurements or the location, linking customers and Orders, cancelling, archiving and deleting. On a shared login, work counts for whoever was picked in Working as on that device. Logins are grouped by the role they hold today."
- Presets: "Last 7 days", "Last 30 days", "Last 90 days". DateRangePicker `aria-label="Staff work dates"`.
- History callout: "Staff work is recorded from {23 Dec 2026}. Results before then only show who measured them, from Measured by."
- Tiles: "Results worked on" / "by {n} Staff profiles" · "Measured by Staff" / "{n} measured by the customer" · "Built" / "build or fillings saved" · "Nobody chosen" / "not credited to a Staff profile" (counts "No Staff profile" work too; slice 02 review, 2026-12-21).
- Table: sr-only caption "Staff work from {from} to {to}"; heads "Staff profile", "Results", "Measured", "Built", "Payment", "Other", "Latest". Login row: "{email}", role chip, "Shared login · {n} profiles" / "Personal login", chip "Deactivated". Profile chips: "Archived". Unattributed rows: "Nobody chosen" (InfoTip "Work done on {email} while nobody had picked who they were in Working as."), "No Staff profile". Zero: "—" (sr "none").
- Drill: back "Staff work"; `h3` "{name}" / "Nobody chosen on {email}"; sub "{email} · {role} · Shared login" / "Personal login"; chips "All work {n}", "Measured {n}", "Built {n}", "Payment {n}", "Other {n}"; heads "Customer", "What {name} did", "Status", "Latest"; row chips "Paired build", "Reorder"; toggle aria "Show times for {customer}"; link aria "Open {customer}'s Result"; times line "{30 Jan, 14:02} {label}"; when counted from the column (`fromMeasuredBy`, any date: decided per Result, not by release date) "Measured · from Measured by on the Result (no time was kept, so this is the Result's date)"; "Showing {n} of {total}", "Load more"; phone button "Open Result".
- Empty and error: §2.8.

---

## 8. Accessibility and repo constraints

- **Rail**: `<nav aria-label="Roles">` with a list of `<button>`s; the selected one has `aria-current="true"`. Below `lg` it is a labelled `Select` ("Role").
- **Lens**: Radix `Tabs` (arrow keys, `role="tablist"`). Triggers are rendered from an array (`LENSES.map(...)`) — `lib/map.mjs` skips any file whose `TabsTrigger` text is not plain, so `.claude/skills/preview/map.test.ts:89` keeps its four page tabs. Writing `<TabsTrigger value="work">Staff work</TabsTrigger>` as plain text in this folder would add "Staff work" to the page's tab list and break that test.
- **Tables**: real `<table>`; `<th scope="col">` for View / Edit (and role names in Compare); the label cell is `<th scope="row">`; each group is its own `<tbody>` whose first row is `<th scope="rowgroup" colSpan>`. Indentation is visual, so every checkbox's `aria-label` carries the full path: "Manager: Orders › Refund money, Edit".
- **Disabled and read-only**: a disabled cell's reason is reachable by keyboard and touch (the lock is an `InfoTip` button), and linked with `aria-describedby`. Marks are `<span>` with sr text ("View: yes", "Edit: no").
- **Changed rows**: amber bar plus the word "Changed" (sr-visible). The save bar is `role="region" aria-label="Unsaved changes"`. Sonner toasts are polite live regions.
- **Staff work**: tiles are plain text; numbers `tabular-nums`; "—" has sr "none". Profile names are `<button>`s ("Open Amy's Results"); the row's click is a mouse convenience only. Drill heading takes focus on open; back restores focus to the row. Loading uses `aria-busy` on the region.
- **Phones**: 44px targets (`max-md:min-h-11`, `MobileListRow` `min-h-14`, Switch hit area), `active:bg-press`, no hover-only information (`title` is never the only carrier of a reason).
- **Lint**: no new `useEffect` (loads happen in handlers and server actions; `useKeyedLoad` is not needed because initial data comes from the server); no comments except `ponytail:`; no native date inputs (`DateRangePicker`); no `Date.now()` in render (`useState(() => Date.now())`, as `members-tab.tsx`).
- **Data never leaks**: Staff work is loaded only by `page.tsx` under `canSeeStaffWork` and by actions that `assertAdmin("users-staff-work")`. Hiding the lens is never the only protection (CONTEXT, Permission).

---

## 9. Slice split (UI build)

> See the note under §6 Row model: 3a renders `permissionRows()`; read `access-rows.ts`, `under`/`editOf` and full-path labels below as superseded.

Both slices are ACCESS paths (`scripts/pr-risk.mjs`), so each waits for the owner. Both depend on PRD slice 01 (catalog: Edit keys, tab rows, refund rows, `unlocks`, `under`/`editOf`, full-path labels, and `users-staff-work` with `requires: ["users-roles", "results"]`).

### 3a — Access: the workspace and the View/Edit editor (replaces PRD slice 03's UI)

Files:
- New `lib/auth/access-rows.ts` + `lib/auth/__tests__/access-rows.test.ts` (the PRD's row-model test: `-edit` keys are Edit cells, tab keys are indented, View-only rows have one cell, Refund money is edit-only under Orders and Returns, Staff work is depth 2 under Roles, Categories View follows Products).
- Rewrite `app/[lang]/settings/users/roles-tab.tsx` as the shell (scope, lens slot, drafts, URL sync).
- New `roles-rail.tsx`, `roles-header.tsx`, `roles-editor.tsx`, `roles-compare.tsx`, `roles-cell.tsx`, `roles-save-bar.tsx`, `roles-dialogs.tsx` (moves `CreateRoleDialog`, replaces `RoleDetailSheet`).
- `tabs.ts`: `parseRolesView` (scope, lens, profile, range, kind) with tests; lens `work` falls back unless allowed.
- `page.tsx`: `canEditRoles`, `canSeeStaffWork`, `initialView`; `users-client.tsx`: pass them through.
- Tests: `users-render.test.tsx` (roles default still renders "Fulfilment", "Page Builder", "Reply to Google reviews"; read-only renders no "New role"; built-in banner), `permission-matrix.test.ts` cases from slice 01.
- `components/settings/settings-mobile.check.ts`: pin the phone role list and the editor's switch rows.
- 3a renders the lens strip only when it is handed Staff work content, so it ships with Access alone and no dead tab.

### 3b — Staff work: summary, drill, phone

Files:
- New `staff-work-panel.tsx`, `staff-work-profile.tsx`, `staff-work-actions.ts` (`"use server"`, `assertAdmin("users-staff-work")`).
- New `lib/staff/work-kinds.ts` (+ test). Consumes `lib/staff/work.ts` from the data slice (recording every Result action and the loader are not UI work).
- Wiring (small, after 3a): `roles-tab.tsx` lens content, `page.tsx` initial load, `tabs.ts` already parses `show=work`.
- Tests: `page-keys-by-route.test.ts` Users row widened; a server-page test (pattern `customers/[id]/__tests__/customer-page-people.test.tsx`) proving a role without `users-staff-work` gets no lens and the loader is never called, and `?show=work` falls back to Access; an action test returning 403-equivalent (`Forbidden`) without the key; render tests for summary, drill, empty and "Nobody chosen".
- Preview fixtures: a `staff-work.mjs` fixture (shared login with Amy/Ben/Chloe, a personal login, audit rows, a custom role holding `users`+`users-roles` only) and screenshots: Owner desktop + phone on `?tab=roles&show=work`, the drill, and the custom role (no Staff work lens).

3b's panel components, actions and tests can be built in parallel with 3a; only the three wiring edits wait for 3a to merge. If 3a is too large for one PR, split it as 3a-i (row model, shell, rail, header, editor, save bar, dialogs, phone editor) and 3a-ii (Compare desktop + phone two-role compare); until 3a-ii lands, "All roles × Access" on desktop shows the phone-style role list.

---

## 10. Needs an owner decision

1. **Default view when opening Roles**: Access (recommended: the tab is "Roles", and the grid they know is the landing) or Staff work for those who hold it (one fewer click for the frequent task).
2. **Counting rules**: a Paired build counts as one Result (recommended), and a Reorder's copied Measured by does not count as new measuring (recommended).
3. **Profiles with no work in the dates**: shown, muted, with "—" (recommended, it answers "did Chloe do anything this week?"), or hidden.
4. **Compare stays editable on desktop** (recommended, keeps today's cross-role edits) or becomes read-only, with edits only in the per-role editor.
5. **Company › Agents and Assets** are missing from the PRD's page table, but both have server actions (`company/agents/actions.ts`, `company/assets/actions.ts`), so by the PRD's rule each gets an Edit key. Confirm for slice 01. The mockup shows them with View | Edit.
6. **Showroom** is in the PRD's View-only list, but its key was retired (`20261202100000_retire_showroom_and_shopify_link_keys.sql`). Drop it from the list; View-only rows are now Audit log, Documentation and Staff work.
7. **The "recorded from" date** in the history note is the release day of the recording slice; it is a constant set when that slice merges.

### Owner answers (2026-12-21)

The owner approved the design as drawn ("Build as designed"), with:

1. **Default view:** Access.
2. **Counting:** as recommended — a Paired build counts as one Result (a "Paired build" chip), and a Reorder's copied Measured by is not counted. Recording still writes one audit row per Result; the reader folds the pair.
3. **Idle profiles:** shown, muted, with "—" (the recommendation, part of the approved design).
4. **Compare:** stays editable on desktop.
5. **Company › Agents and Assets:** each gets View + Edit (`company-edit`, `company-assets-edit`), in slice 01.
6. **Showroom:** dropped from the View-only list (key retired).
7. **"Recorded from" date:** the reader computes it from the data (the earliest row of an action slice 01 introduced), so no constant needs setting at merge.
