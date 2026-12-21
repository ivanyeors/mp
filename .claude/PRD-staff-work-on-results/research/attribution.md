# Research A: staff attribution on Results (read-only survey)

Repo: `/home/user/mp` at `fa056e7` (branch `claude/amazing-allen-1akhz6`). Every claim has a file:line. Nothing was edited and no database was queried, so live volumes are unknown.

Terms used below (from `CONTEXT.md`):
- **Member** is a login, an `admin_users` row (`CONTEXT.md:334`).
- **Staff profile** is a person, an `mp_staff` row under a Member (`CONTEXT.md:350`).
- **Working as** is the profile the person at a shared login picked. It is used for attribution only.

---

## 1. Columns and tables that record a staff actor on a Result

### On `mp_config_responses` (the Result row itself)

| Column | Type / FK | Who it names | Written by | Notes |
|---|---|---|---|---|
| `measured_by_type` | `text not null default 'by_user'` | `'staff'` or `'by_user'` | `supabase/migrations/0025_staff_management.sql:41` | A check constraint ties type and id together (`0025…:52-58`). **The default `'by_user'` means "the customer measured" and "never set" look the same.** It also drives the measurement fee (`CONTEXT.md:246`). |
| `measured_by_staff_id` | `uuid → mp_staff(id) on delete set null` | **Staff profile** | `0025_staff_management.sql:42` | Indexed: `20260902010000_fk_indexes_and_invoker_views.sql:24`. This is the only per-Result **profile-level** attribution that is durable and backfilled. It holds the latest value only, with no history. |
| `assisted_by_admin_id` | `uuid → admin_users(id) on delete set null` | **Member**, not a profile | `20260912000000_admin_assist_code.sql:25-29` | Resolved from the `?assist=` code when the Result is created (`app/api/mp-config/responses/route.ts:463-469`, `lib/assist-link/index.ts:10-24`). Nothing reads it except reorder cloning (`lib/results/reorder.ts:11`). No UI shows it. On a shared login you cannot tell which person sent the link. |
| `assigned_at` | `timestamptz` | none (a timestamp only) | `20260916054222_result_payment_reminders.sql:14` | Set by Save assignment (`app/api/results/[id]/assign/route.ts:448`) and by Request payment from Dropped (`app/api/results/[id]/request-payment/route.ts:~140`). **There is no `assigned_by`.** |
| `archived_at` | `timestamptz` | none | `20261206120000_result_archive.sql:6-7` | Who archived is only in the Audit Log. |
| `data.pillowForBy` | jsonb key, value `"staff"` | only "Staff", not who | `app/api/results/[id]/customer/route.ts:70-71` | A boolean-like marker. |
| `data.linkedEmail` / `data.linkedPhone` | jsonb marks | none | `20261218210000_result_link_marks.sql:5-10` | Marks that a Staff link happened. They do not say who. |
| `reordered_from` | `uuid → mp_config_responses` | none | `20260916063740_result_reordered_from.sql:12-14` | **A reorder clones `measured_by_*` and `assisted_by_admin_id`** (`lib/results/reorder.ts:6-11`), so one staff member's work appears on two Results unless the tab de-duplicates on `reordered_from`. |
| `paired_build_id` | self FK | none | `20261020004221_result_paired_build.sql` | A Paired build is two Results. hold/submit copies `measured_by` onto the companion (`app/api/results/hold/submit.ts:1067-1068`). |

There are no `accepted_by`, `declined_by`, `cancelled_by`, `assigned_by`, `archived_by`, `linked_by` or `paid_in_store_by` columns. Accept and decline are customer actions, gated by token or by the signed-in customer (`app/api/results/[id]/accept/route.ts:62`, `decline/route.ts:51`, `lib/results/access.ts:9-19`).

### Neighbouring tables that name an actor for a Result's Order

| Table / column | Who | Where written | Notes |
|---|---|---|---|
| `order_payment_links.created_by uuid` (no FK) and `created_by_email text` | auth user id and **Member email** | `20261107120000_order_payment_links.sql:23-24`. Written at `lib/staff-orders/from-result.ts:430` | One row per Order. Email-level only, no profile. |
| `order_timeline.message` and `metadata.created_by` | **Member email** as free text | `lib/staff-orders/from-result.ts:486-491` ("Order made by …"), `lib/staff-orders/mark-paid.ts:117-152` ("Marked paid by …"), `lib/staff-orders/send.ts:119`, unlink RPC `20261218220000_result_unlink_order.sql:234-240` (`p_staff` = `ctx.email`, `lib/results/customer-unlink.ts:454`) | Free text plus jsonb, keyed by Order not Result. **Order cancel writes "Staff cancelled unpaid order" with no actor** (`app/api/shop/orders/[id]/cancel/route.ts:163-168`). |
| `order_payments` metadata `marked_by` | Member email | `lib/staff-orders/mark-paid.ts:117,139,346` | |

### The established convention elsewhere

Other features already use a pair of columns, filled with `actingProfile()`:
- `<verb>_by_user_id → auth.users`, plus
- `<verb>_by_profile_id → mp_staff`.

Examples: `customer_pillows.linked_by_user_id/linked_by_profile_id` (`20261105155549_customer_pillows.sql:30-31`), `customer_bolsters` (`20261215100000_staff_fitting_records.sql:70-71`), and `customer_followups.created_by_profile_id/done_by_profile_id` (`20261020132000_customer_followups.sql:36,39`). Results never adopted it.

---

## 2. The Audit Log

**Table:** `admin_audit_log` (`supabase/migrations/0041_admin_audit_log.sql:9-19`).

| Column | Type | Meaning |
|---|---|---|
| `id` | uuid | Row id |
| `actor_id` | uuid, **no FK** | **auth user id** (`AdminContext.userId`, `lib/auth/admin.ts:62,79`). This is not `admin_users.id`. You map it with `admin_users.auth_user_id` (`0038_admin_rbac.sql:11`). |
| `actor_email` | text | The Member's email at write time |
| `actor_profile_id` | uuid → `mp_staff(id)` on delete set null | The "working as" profile (`20261004140000_audit_actor_profile.sql:9-10`) |
| `action` | text | The action name |
| `entity_type` | text | The kind of thing acted on |
| `entity_id` | text | That thing's id |
| `before`, `after` | jsonb | Snapshots |
| `created_at` | timestamptz | When |

Indexes:
- `created_at desc` (`0041…:21-22`)
- `actor_profile_id` (`20261004140000…:13`)
- `(entity_type, entity_id, created_at desc)` (`20261020113000_admin_audit_log_entity_index.sql:18-19`)
- **There is no index on `actor_id` or `action`.**

Access is service-role only (`0041…:24-30`, `20261216130000_anon_least_privilege.sql:11`).

**Writer:** `lib/auth/audit.ts:14-36`.
- `adminActionRecorded` inserts one row and **swallows every error** (`audit.ts:28-31`).
- `recordAdminAction` discards the boolean (`audit.ts:34-36`).
- Every caller writes the audit row **after** the mutation, as a separate statement with no transaction. Any failure loses the row silently. The repo's own migration calls it "best-effort" (`20261218210000_result_link_marks.sql:38`).

**Profile resolution:** `audit.ts:17` calls **`getWorkingAs`**, which reads the cookie only (`lib/staff/working-as.ts:34-42`). It does not call `actingProfile`, which falls back to the login's sole profile (`working-as.ts:44-49`). The consequences:
- **Personal login (one profile):** `actor_profile_id` is always null. The picker is hidden when a login has fewer than 2 profiles (`components/settings/working-as-picker.tsx:17`), so the cookie is never set.
- **Shared login where nobody picked:** null.
- **Shared login that picked:** filled.

The profile is derivable afterwards from `actor_id → admin_users.auth_user_id → mp_staff where admin_user_id = …`, but only if the login still has exactly one profile.

**A rollout caveat I could not verify:** PRD slice 10 says the migration was "not yet applied to production" (`.claude/PRD-users-permissions-rbac/issues/10-working-as-profile.md:6`). If the column were missing, every audit insert by a picked profile would fail and be swallowed. Later migrations make it very likely applied, but check `list_migrations` before relying on it.

### Every Result-related audit write

| Action | entity_type | entity_id | Where | Actor carries memberId (so profile possible)? |
|---|---|---|---|---|
| `result.cancel` | `mp_config_response` | Result id. A pair cascade appears only in `after.pairedCancelled`. | `app/api/results/[id]/cancel/route.ts:113-125` | yes (`getAdminContext()`) |
| `result.filling_mix.save` | `mp_config_response` | Result id | `app/api/results/[id]/filling-mix/route.ts:129-140` | yes |
| `result.finish_order` (with outcomes, refusals included) | `mp_config_response` | Result id | `app/api/results/[id]/finish-order/route.ts:109-117` | yes |
| `result.archive` / `result.unarchive` | `mp_config_response` | one row per Result | `app/api/results/archive/route.ts:88-99` | yes |
| `result.delete` | `mp_config_response` | Result id | `app/api/mp-config/responses/[id]/route.ts:130-136` | yes |
| `result.customer_link` | **`result`** | Result id, one row per pair member | `app/api/results/[id]/customer/route.ts:208-230` | yes (`ctx`) |
| `result.customer_unlink` | **`result`** | Result id | `lib/results/customer-unlink.ts:477-500` | yes |
| `order.staff_create_from_result` (Pay / Pay in-store) | **`order`** | **Order id**. Result ids are in `after.result_ids`. | `app/api/staff-orders/from-result/route.ts:93-100` | yes |
| `order.staff_create_from_result` (Record paid in-store on a Dropped Result) | `order` | Order id. `after.result_ids` and `after.studio_id`. | `app/api/results/[id]/paid-in-store/route.ts:72-88` | yes |
| `order.mark_paid` (Record paid in-store) | `order` | Order id only | `app/api/results/[id]/paid-in-store/route.ts:94-107` | yes |
| `order.mark_paid` (Orders page, which completes a Pay in-store) | `order` | Order id only | `app/api/staff-orders/[id]/mark-paid/route.ts:34-37` | yes |
| `order.payment_link_send` | `order` | Order id only | `app/api/staff-orders/[id]/send/route.ts:29-32` | yes |

**`entity_type` is inconsistent for the same kind of thing.** Results are logged under three names: `mp_config_response`, `result`, and `order`. In the `order` case, the Result appears only inside `after.result_ids`, or by joining `mp_config_responses.order_id`. That join drifts: a Dropped Result that is paid again gets a new `order_id` (`CONTEXT.md:50`), and `lib/staff-orders/from-result.ts:376` resets it.

### Readers

**`/settings/audit-log`** (`app/[lang]/settings/audit-log/page.tsx`):
- It reads `select *`, newest first, **with a hard limit of 200 and no pagination** (`:56-60`).
- The only filter is the `?entity=` chips, and those cover access entities only: member, role, staff_profile, telegram_link (`lib/auth/audit-diff.ts:3-13`). **There is no Result, actor, profile, action or date filter.**
- It resolves profile names with a second query (`page.tsx:63-67`) and renders "email as Profile" (`:72-75`, `:171-176`).
- It is gated by the `audit-log` permission (`:48`, `lib/auth/permissions.ts:58`).

**Other readers:**
- The Customer timeline reads `result.cancel` by entity (`lib/crm/timeline/sources/results.ts:138-166`). It shows "Cancelled by Staff" without a name (`:161`).
- The link-marks backfill reads `result.customer_link` (`20261218210000_result_link_marks.sql:58-68`).

**Verdict:** the Audit Log cannot reconstruct "who did what on which Result" today. The staff actions that matter most are not logged (section 5). Results are logged under three entity types. Profiles are missing for personal logins. Writes are best-effort.

---

## 3. "Working as"

- **Storage:** an httpOnly cookie `mp_working_as=<mp_staff.id>`. It is `sameSite=lax`, lasts 1 year, and is set by `POST /api/admin/working-as` (`app/api/admin/working-as/route.ts:23-46`, `lib/staff/working-as.ts:4-6`). Nothing about it is stored on `admin_users`.
- **Validation:** `validWorkingAs(memberId, value)` accepts only a live profile of the signed-in Member (`working-as.ts:23-32`). Permissions never read it (`10-working-as-profile.md:28`).
- **Two resolvers:**
  - `getWorkingAs` reads the cookie only (`working-as.ts:34-42`).
  - `actingProfile` reads the cookie, else the sole profile (`working-as.ts:44-49`).
- **Where it is set from the UI:**
  - the Admin header picker, shown only when a login has 2 or more profiles (`components/settings/working-as-picker.tsx:17`, `app/[lang]/settings/layout.tsx:10-18`);
  - the configurator's "Who's measuring?" start screen on a shared login with nobody picked (`components/configurator/who-is-measuring.tsx:25-42`, `app/[lang]/mp-config/page.tsx:97-101`).
- **Where it is stamped on Results (`actingProfile`):**
  - Draft creation from a Staff session with no `measuredBy` in the body (`app/api/mp-config/responses/route.ts:440-447`);
  - hold or in-person submit for a new row (`app/api/results/hold/submit.ts:713-723`, written at `:911-913` and on the companion at `:1067-1068`). An existing Draft keeps its own value (`:913`).
- **Where it is stamped in the Audit Log:** `getWorkingAs` only (`lib/auth/audit.ts:17`). The rule is inconsistent across the codebase: CRM, pillow links and followups use `actingProfile`, while audit, points, aftercare, campaigns and imports use `getWorkingAs` (see `grep actingProfile|getWorkingAs`).
- **Shared versus personal login:**
  - A **personal login** gets its profile on new Results through the `actingProfile` fallback, but **never in the Audit Log**.
  - A **shared login** is attributed only after someone picks. The cookie is per device and lasts a year, so "who picked last on this iPad" is what gets recorded. It is attribution, not proof.
- **Client-settable `measuredBy`:** on create, `measuredBy` is applied from the request body with no Staff check (`responses/route.ts:289-292`). It is validated only as a live profile (`:449-462`, `lib/staff/admin.ts:242-246`). The Results UI also overwrites it freely:
  - the Telegram "Who measured?" dialog (`app/[lang]/settings/results/results-client.tsx:430-445,625-644`);
  - the detail page picker (`app/[lang]/settings/results/[id]/result-detail-client.tsx:1064-1083`).

  So `measured_by_staff_id` is an editable label, not an audit fact.

---

## 4. Every server write path that changes a Result

Legend for the "Records acting Member/profile today?" column:
- **AL** = an Audit Log row
- **col** = a column on the Result
- **TL** = order_timeline text
- **none** = no record of who did it

| # | Route / function | Action in plain words | Who can call | Records acting Member/profile today? |
|---|---|---|---|---|
| 1 | `POST /api/mp-config/responses`, `app/api/mp-config/responses/route.ts:279-618` (upsert at `:505`) | Configurator Draft create and autosave. **Staff use the same route to:** edit measurements on Result detail (`result-detail-client.tsx:1040-1050`), change Measured by (`:1064-1083`, `results-client.tsx:430-445`), set Location (`results-client.tsx:450-465`), **Send to Telegram / in-store finalize**, which sets `is_final` and moves a Draft to `held` (`results-client.tsx:545-560`, `route.ts:492-503,529-596`, `lib/results/instore-finalize.ts:38`) | guest, Result token, or Staff with `results` (`route.ts:372-376`) | **col:** `measured_by_*` on create (`:440-447`) and `assisted_by_admin_id` (Member) on assist create (`:463-469`). **No AL for any Staff edit.** Who sent to Telegram, edited measurements, changed Measured by or Location: none. |
| 2 | `DELETE /api/mp-config/responses/[id]`, `app/api/mp-config/responses/[id]/route.ts:70-138` | Delete a Result (can release a hold or cancel the pair) | Staff `results` | AL `result.delete` |
| 3 | `submitResult` via `POST /api/results/hold`, `app/api/results/hold/route.ts:39-46` and `submit.ts:290+` | Customer, partner or Staff device takes an Authorization hold, or sends a card request (`handover`, Staff only, `submit.ts:821-823`) | public, Staff for handover | col `measured_by_*` only on new rows (`:911-913`). **The card request sender is not recorded.** |
| 4 | `submitResult(…,"in_person")` via `POST /api/staff-orders/from-result`, `app/api/staff-orders/from-result/route.ts:25-126` | **Pay / Pay in-store** on a Staff device: writes the Result and makes an unpaid Order | Staff `orders` | col `measured_by_*` (new row). AL `order.staff_create_from_result` (entity order, `after.result_ids`) at `:93-100`. TL "Order made by email" (`lib/staff-orders/from-result.ts:486-491`). `order_payment_links.created_by(_email)` (`:430`). |
| 5 | `POST /api/results/[id]/assign`, `app/api/results/[id]/assign/route.ts:110-560` (update `:439-451`, placements `:476-497`) | **Save assignment / Finish customisation…**: size, tier, filling template, x-ray mix, price, `held→assigned`, emails the customer | Staff `results` (`:114`) | **none.** Only `assigned_at` (`:448`). No audit import in the file. This is the core "worked on" act. |
| 6 | `POST /api/results/[id]/filling-mix`, `filling-mix/route.ts:62-140` | Save the x-ray filling mix on its own | Staff `results` | AL `result.filling_mix.save` |
| 7 | `POST /api/results/[id]/reconfigure`, `reconfigure/route.ts:64-290` (update `:251-256`, placements `:274`) | Change preferences, add-ons, shipping and fillings on an assigned Result, then reprice | Staff `results` (`:68`) | **none** |
| 8 | `POST /api/results/[id]/request-payment`, `request-payment/route.ts:201+` (updates `~:140,~:165,:259-266`) | **Request payment**: reprices, can move a Dropped Result to `assigned`, emails the customer | Staff `results` (`:205`) | **none** (`assigned_at` is reset on the Dropped path) |
| 9 | `POST /api/results/[id]/card-request`, `card-request/route.ts:56-115` | Re-send the Card request link (renews it and emails) | Staff `results` | **none** |
| 10 | `POST /api/results/[id]/cancel`, `cancel/route.ts:24-125` | Cancel a Result (releases the hold, cascades the pair) | Staff `results` | AL `result.cancel` |
| 11 | `POST /api/results/archive`, `archive/route.ts:33-102` | Archive / Unarchive, bulk | Staff `results` | AL per row (`result.archive` / `result.unarchive`) |
| 12 | `POST /api/results/[id]/finish-order`, `finish-order/route.ts:48+` | Finish this Order: settle an already-paid Result into its Order | Staff `results` | AL `result.finish_order`, including refusals |
| 13 | `POST /api/results/[id]/paid-in-store`, `paid-in-store/route.ts:49-110` | **Record paid in-store** on a Dropped Result: make the Order and mark it paid | Staff `results` + `orders` | AL `order.staff_create_from_result` and `order.mark_paid` (entity order). TL "Marked paid by email" (`lib/staff-orders/mark-paid.ts:139-142`). |
| 14 | `POST /api/results/[id]/customer`, `customer/route.ts:82-235` | **Link customer…** | Staff `customers-edit` | AL `result.customer_link` (entity `result`) |
| 15 | `POST /api/results/[id]/customer/unlink`, `customer/unlink/route.ts:30-36` and `lib/results/customer-unlink.ts` | **Unlink customer** (moves the Order and claws back Points) | `customers-edit` + `results` | AL `result.customer_unlink`. TL via RPC `p_staff` email (`customer-unlink.ts:454`). |
| 16 | `POST /api/results/[id]/finish`, `finish/route.ts:28-160` (update `:142`) | Finish page: choose preferences, add-ons and shipping on an assigned build | customer token **or Staff `results`** (`:51-53`) | **none.** A Staff finish cannot be told apart from a customer finish. |
| 17 | `POST/DELETE /api/shop/orders/[id]/mp-config-link`, `app/api/shop/orders/[id]/mp-config-link/route.ts:32-135` | Orders page: link or unlink a Result to an Order, or **create a blank Result** for an Order (`:78-95`) | Staff `orders` | **none.** The blank Result also gets no `measured_by` stamp. |
| 18 | `POST /api/staff-orders/[id]/mark-paid`, `app/api/staff-orders/[id]/mark-paid/route.ts:12-40` | Mark as paid on a Pay in-store Order, which settles the Result | Staff `orders` | AL `order.mark_paid` (Order id only). TL email. |
| 19 | `POST /api/shop/orders/[id]/cancel`, `app/api/shop/orders/[id]/cancel/route.ts` | Cancel an unpaid in-store Order, which makes the Result a Dropped Result | Staff `orders` | **none.** The TL has no actor (`:163-168`). |
| 20 | `POST /api/results/[id]/accept`, `/decline`, `/card-hold`, `/reorder` | Customer accepts, declines, authorises a card, or reorders | token or signed-in customer only (`lib/results/access.ts:9-19`) | n/a (customer). A reorder clones staff attribution (`lib/results/reorder.ts:6-11`). |
| 21 | System: Stripe webhook, crons (`app/api/cron/results-sla`, `lib/results/card-request-expire.ts:32`, `lib/results/pair-ending.ts:64`, `lib/configurator/pre-order-restock.ts`), recommendation record (`lib/results/admin/response-detail.ts:227`) | expiry, capture, notifications | system | n/a |
| 22 | `PUT /api/results/sla-settings`, `sla-settings/route.ts:80` | SLA settings (site settings, not a Result) | Staff `results` | n/a |

There are no Server Actions under `app/[lang]/settings/results/**`. Every write goes through the API routes above.

---

## 5. Gaps: staff actions on a Result that record nobody

The worst gaps are the work itself:
1. **Save assignment / Finish customisation…** (#5). This is composing the build and x-ray fillings, which is what "worked on" most means. It records a timestamp only.
2. **Reconfigure** (#7).
3. **Request payment** (#8), including moving a Dropped Result back to *Waiting on customer*.
4. **Card request re-send** (#9), and **card request sent at hold** (#3, `handover`).
5. **Send to Telegram / in-store finalize** (Draft → `held`), **measurement edits**, **Measured by changes**, and **Location changes**. All go through #1 with no audit. The current value of Measured by overwrites the previous one with no history.
6. **Staff finishing on the customer's behalf** (#16).
7. **Order ↔ Result link, unlink and blank-Result creation** from Orders (#17).
8. **Cancel of an in-store Order** that drops the Result (#19).
9. **Which person sent an Assist link.** Only the Member is stored (`assisted_by_admin_id`), never the profile.

Cross-cutting gaps:
- **The profile is missing for personal logins** on every audit row (`audit.ts:17` uses `getWorkingAs`).
- **There is no "measured-by changed from X to Y" history.**

---

## 6. Existing UI that shows staff attribution on Results

- **Result detail:** the "Measured by" card with an editable picker (`app/[lang]/settings/results/[id]/result-measured-by-card.tsx:4-16`, `result-detail-client.tsx:1503-1509,2178,2191`). There is a fee note "Measured by staff, so the measurement fee applies" (`:1787-1789`). Read-only fallbacks are "A staff profile that no longer exists" and "A staff member" (`lib/results/measured-by.ts:60-73`).
- **Results list:** **no Measured-by column.** The headers are Customer, Build, Channel, Status, Amount, actions (`results-client.tsx:1471-1476`). Measured by appears only in the "Who measured?" dialog before Send to Telegram (`:1105-1133`).
- **Telegram post:** the line "Measured by: <profile name>" (`app/api/mp-config/responses/route.ts:537-560`).
- **Audit Log:** "email as Profile" (`app/[lang]/settings/audit-log/page.tsx:72-75,171-176`).
- **Customer timeline:** "Cancelled by Staff: …" with no name (`lib/crm/timeline/sources/results.ts:161`).
- **Order timeline:** "Order made by <email>", "Marked paid by <email>" (`lib/staff-orders/from-result.ts:489`, `lib/staff-orders/mark-paid.ts:118,142`).
- **The staff list itself:** the Results page loads profiles. Login emails appear only for holders of `users` (`app/[lang]/settings/results/page.tsx:21,32`).

---

## 7. Volume signals (code and migrations only)

- On 2026-10-04 there were 3 Members, all Owner (`20261004100000_admin_roles.sql:77`).
- On the same date there were 6 profiles (Kai Lin, Ivan, Darren, Jess, Wang Ying, Winnie) and **no Result referenced a profile yet** (`20261004110000_staff_profiles.sql:13-15`). Profile-level attribution only exists from October 2026.
- The Results queue pages 200 at a time (`lib/results/admin/queue-page.ts:4`). The Audit Log viewer shows only the latest 200 across everything.
- Indexes already exist for a Staff-centric read: `measured_by_staff_id` (partial) and `admin_audit_log.actor_profile_id`. There is none on `admin_audit_log.actor_id` or `(entity_type, action)`.

---

## Recommendation: what the new tab should read

**Option A: use what exists, no migration.**
- Reads: Results joined to `mp_staff` through `measured_by_staff_id`, plus `assisted_by_admin_id`, plus `admin_audit_log` rows unioned across the three entity_types (`order` rows through `after->'result_ids'`).
- Pros: ships now and has history.
- Cons: misses Save assignment, Request payment, Reconfigure, Telegram/finalize and edits. That is most of the real work. Profiles are null on personal logins. The jsonb join drifts.
- **Not good enough alone.**

**Option B (recommended): make the Audit Log the single source, and close the gaps first.**
1. Add `recordAdminAction` to #1 (Staff edits only: measured-by, measurements, location, `is_final`), #3 handover, #5, #7, #8, #9, #16 (when Staff), #17 and #19.
2. In `lib/auth/audit.ts:17`, use `actingProfile` instead of `getWorkingAs`, so personal logins get their profile. Check the PRD-10 "older schema" rationale first. It is moot once the column is confirmed live.
3. Log every Result action as `entity_type = 'mp_config_response'`, `entity_id = <result id>`, one row per pair member. Order-level actions keep their order row **and** add a Result-keyed row, or the reader joins on `after.result_ids`.

The tab then reads `admin_audit_log where entity_type in (…) and action like 'result.%'`, joined to `mp_config_responses` and `mp_staff`/`admin_users`, plus `measured_by_staff_id` as the backfilled "Measured by" fact.
- **Migration:** none needed for data. An optional index-only migration `(entity_type, action, created_at desc)` and `(actor_id)` would help, or a read-only SQL view to normalise entity types.
- **Trade-offs:** writes stay best-effort, so the tab is close to complete rather than guaranteed. History before the deploy is only `measured_by` plus whatever audit rows exist.

**Option C: a new `result_staff_events` table.**
- Shape: `result_id → mp_config_responses`, `member_id → admin_users`, `profile_id → mp_staff`, `action`, `at`, `meta`. It would be written in the same route, ideally in the same RPC or transaction as the change.
- Pros: FK integrity, cheap per-Result and per-Staff queries, and it can be made transactional (not best-effort).
- Cons: **needs a Supabase migration** and duplicates the Audit Log. A DB trigger cannot see the acting Staff, because writes are service-role, so the app must pass the actor anyway.
- Choose this only if the owner needs guaranteed or reportable numbers, such as per-Staff counts or commission-like use.

**Option D: columns on `mp_config_responses`**, following the existing `*_by_user_id` / `*_by_profile_id` convention (e.g. `assigned_by_profile_id`).
- Pros: simple "current owner" display.
- Cons: last-writer-only, a migration per action, no history.
- Worth adding just `assigned_by_user_id` / `assigned_by_profile_id` if the tab needs a list column like "Built by".

**Flags:**
- Options C and D need migrations. Option B needs at most an index-only migration.
- **Before relying on `actor_profile_id`, confirm `20261004140000_audit_actor_profile.sql` is applied in production.** PRD slice 10 says it was not at the time, and a missing column silently drops audit rows.
