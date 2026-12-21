# PRD: Staff work on Results (who worked on which Result)

Status: Ready. The owner answered every decision on 2026-12-21 (see "Owner decisions").
Source: Owner, 2026-12-21: "in our admin permissions, can we have a tab only admin permission can see which staff worked on which results? … we might need to also redesign permission for in page tabs as well."
Builds on: PRD `users-permissions-rbac` (done; Staff profiles, Working as, Audit Log profile column), PRD `permissions-view-edit` (built alongside this one; tab rows, the Roles redesign).
Research (2026-12-21, kept with this PRD): `research/attribution.md`, `research/permissions.md`, `research/ui.md`.

## Problem Statement

The owner cannot tell which **Staff profile** worked on which **Result**.

- **Measured by** (`mp_config_responses.measured_by_staff_id`) is the only person-level record on a Result. It is an editable label: Staff overwrite it from Result detail and the Telegram "Who measured?" dialog, and nothing keeps the old value.
- The work that matters most records nobody. **Save assignment / Finish customisation…** (`app/api/results/[id]/assign/route.ts`), **Reconfigure**, **Request payment**, **Card request**, **Send to Telegram / in-store finalize**, measurement and Location edits, Staff finishing on the customer's behalf, linking or creating a Result from Orders, and cancelling an in-store Order that drops a Result write no Audit Log row (research/attribution.md §4–5).
- Where the Audit Log does record a Result action, it names the login, not always the person. `lib/auth/audit.ts` reads the "working as" cookie only (`getWorkingAs`), so a personal login (one Staff profile, never shown the picker) gets no profile on any audit row.
- The same Result is logged under three `entity_type`s (`mp_config_response`, `result`, and `order` with the Result ids inside `after`).
- The Audit log page shows the newest 200 rows with no Result, Staff or date filter.

## Solution

From the owner's side:

- The **Roles** tab of **Users & permissions** is redesigned (PRD `permissions-view-edit`, slice 03, design in `../PRD-permissions-view-edit/design-roles.md`). It holds each role's access and, for whoever holds the new **Staff work** permission, **which Staff profiles worked on which Results**: per profile, how many Results they measured, built, took payment on or otherwise changed, and when they last worked; drilling into a profile lists its Results with what they did and when, linking to each Result.
- It is not a new tab on Users & permissions (owner, 2026-12-21).
- Owner and Admin see it. A custom role sees it only if the owner ticks **Staff work** for it on the Roles screen.
- From the release on, every Staff action on a Result is recorded with the Staff profile who did it. Results from before show only Measured by, and the panel says so.

From the developer's side:

- **The Audit Log is the one source.** No new table and no migration. Each Staff write path on a Result records one row per Result through one helper, `recordResultWork` (`lib/results/staff-work-record.ts`), with `entity_type = 'mp_config_response'`, `entity_id = <result id>`, and an action from a closed vocabulary. An AST test fails if a Staff write path under the Result routes doesn't call it.
- `lib/auth/audit.ts` resolves the profile with `actingProfile` (cookie, else the login's only live profile), so personal logins are named on every audit row, not only Result ones.
- A reader, `lib/staff/staff-work.ts`, turns audit rows plus `measured_by_staff_id` (and `assisted_by_admin_id` for Assist links) into per-profile counts and per-profile Result lists, over a date range, paginated. It is called from a server action guarded by `users-staff-work`, and the Roles page loads the first page server-side only for a holder of that key.
- New catalog key `users-staff-work` (View only, no href, `requires: ["users-roles", "results"]`, label "Staff work on Results", unlocks "See which Staff profile measured, built, took payment for or changed each Result"). `grants_all` roles hold it; no custom role does on day one; the role migration (`permissions-view-edit` slice 02) does **not** grant it.

## Domain language (lands in `CONTEXT.md` with slice 01)

| Term | Meaning | Avoid |
|------|---------|-------|
| **Staff work** | What a **Staff profile** did on a **Result**, as recorded in the Audit Log: one row per Result per action, naming the login and the profile. Read on the Roles screen by a holder of `users-staff-work`. Attribution, never authorisation (like **Working as**). | "activity" (vague), "audit" in UI copy, "staff member" |
| **Kind of work** | The grouping the Staff work panel counts by: **Measured**, **Built**, **Payment**, **Other** (table below). | Counting raw audit actions in the UI |

## Action vocabulary (closed; `lib/results/staff-work-record.ts` exports it)

| Action | Kind | Written by |
|---|---|---|
| `result.measured_by_set` (on create, the stamped profile) and `result.measured_by_change` (`before`/`after` profile ids) | Measured | `POST /api/mp-config/responses` (Staff session), `results/hold/submit.ts` (new row from a Staff device) |
| `result.send_to_build_team` | Other | `POST /api/mp-config/responses` when a Staff session finalizes (`is_final`/`held`) |
| `result.measurements_edit`, `result.location_change` | Other | `POST /api/mp-config/responses`, Staff edit of a Result that is not a Draft |
| `result.assign` (Save assignment / Finish customisation…) | Built | `app/api/results/[id]/assign/route.ts` |
| `result.filling_mix.save` (exists) | Built | `filling-mix/route.ts` |
| `result.reconfigure` | Built | `reconfigure/route.ts` |
| `result.finish_for_customer` | Built | `finish/route.ts`, only when the caller is Staff |
| `result.request_payment`, `result.card_request` | Payment | `request-payment/route.ts`, `card-request/route.ts`, `hold/submit.ts` handover |
| `result.pay_link_made` (Pay), `result.pay_in_store_made` (Pay in-store), `result.paid_in_store` (Record paid in-store), `result.marked_paid` (Mark as paid on its Order) | Payment | `staff-orders/from-result`, `results/[id]/paid-in-store`, `staff-orders/[id]/mark-paid` — one Result-keyed row per Result in addition to the existing `order.*` row |
| `result.cancel`, `result.archive`, `result.unarchive`, `result.delete`, `result.finish_order` (exist) | Other | as today |
| `result.customer_link`, `result.customer_unlink` (exist, `entity_type = 'result'`) | Other | as today; the reader accepts both entity types, writers are not renamed (the link-marks backfill and the Customer timeline read them) |
| `result.order_link`, `result.order_unlink`, `result.created_for_order` | Other | `POST/DELETE /api/shop/orders/[id]/mp-config-link` |
| `result.dropped_by_order_cancel` | Other | `POST /api/shop/orders/[id]/cancel`, or `PATCH /api/shop/orders/[id]` to `cancelled`, when cancelling an unpaid in-store Order drops its Result |

Not recorded: a Draft autosave (Staff or guest), customer actions (accept, decline, card hold, reorder), system writes (webhook, crons). A reorder's copied `measured_by_staff_id` is not counted as work on the new Result (Reorders are left out; Measured comes from each Result's Measured by column as it is now, per Owner decision 5, and `result.measured_by_*` rows credit nobody).

## User Stories

1. As an Owner, I want to see, for a date range, each Staff profile and how many Results they measured, built, took payment on or otherwise changed, so that I know who did the work.
2. As an Owner, I want to open one Staff profile and see each Result they worked on, what they did and when, with a link to the Result, so that I can check their work.
3. As an Owner, I want Staff profiles grouped under their login, and work done on a shared login where nobody picked who they are shown as "Nobody chosen" under that login, so that missing attribution is visible, not hidden.
4. As an Owner, I want this view on the Roles screen and only for Owner, Admin and roles I tick, so that Staff don't see each other's numbers by default.
5. As an Owner, I want a personal login's work named by its one Staff profile everywhere in the Audit Log, so that I don't need a picker to get attribution.
6. As an Owner, I want every Staff action on a Result recorded from now on, so that the view is complete going forward.
7. As an Owner, I want to be told that Results before the release only show Measured by, so that I don't misread old numbers.
8. As a developer, I want a test that fails if a Staff write path on a Result doesn't record Staff work, so that a new button can't skip it.
9. As a developer, I want the Staff work data never sent to a browser without `users-staff-work`, so that hiding the panel is not the only protection.

## Implementation Decisions

- **Recording is best-effort, after the change**, like every audit write today (`adminActionRecorded` swallows errors). A failed audit insert never fails the Staff action. This is attribution, not money.
- **Who is recorded:** `actor_id`/`actor_email` (the login, as today) and `actor_profile_id` from `actingProfile(memberId)`. Callers that build the actor without `memberId` are fixed to pass it.
- **Pairs:** an action on a **Paired build** records one row per Result it changed.
- **Reader** (`lib/staff/staff-work.ts`), pure aggregation over fetched rows so it is unit-testable:
  - Input: date range (default last 30 days), optional profile id, page cursor.
  - Rows: `admin_audit_log` where `entity_type in ('mp_config_response','result')` and `action like 'result.%'` and `created_at` in range; plus `mp_config_responses` created in range for Measured by (the column as it is now, Owner decision 5) and `assisted_by_admin_id`.
  - Attribution key: `actor_profile_id` → the profile; null → "Nobody chosen" under the login resolved from `actor_id` → `admin_users.auth_user_id`.
  - Output: `{ profiles: [{ profileId|null, name, login: {memberId, email}, counts: {measured, built, payment, other}, results: n, lastWorkedAt }], totals, since }` and, per profile, `{ rows: [{ resultId, customerName, customerEmail, kinds[], actions[], status (Result's bucket), lastAt }], nextCursor }`.
  - Archived profiles keep their name. Deleted Results show "Result deleted" without a link.
- **Index:** none needed at today's volume (3 logins, 6 profiles; `created_at desc` index exists). Note it in the PRD; revisit past ~100k audit rows.
- **Access:** the Roles page computes `canSeeStaffWork = hasPermission(ctx, "users-staff-work")` and loads the first page only then; the server action `loadStaffWork` calls `requireAdmin("users-staff-work")` (existing guard names only, so the regex guard tests see it).

## Testing Decisions

| What | Check |
|------|-------|
| Every Staff write path records | `lib/results/__tests__/staff-work-record-coverage.test.ts` (AST): every exported `POST`/`PUT`/`PATCH`/`DELETE` under `app/api/results/**`, `app/api/staff-orders/**`, `app/api/shop/orders/[id]/mp-config-link`, `app/api/shop/orders/[id]/cancel` and the Staff branch of `app/api/mp-config/responses` either calls `recordResultWork` or is a named exception with its reason (customer-only routes, `sla-settings`). Shown failing on the old code. |
| Profile on personal logins | `lib/auth/__tests__/audit.test.ts`: a login with one live profile and no cookie writes `actor_profile_id`; a shared login with no cookie writes null. |
| Route rows | One route test per new action: the insert carries `entity_type='mp_config_response'`, the Result id, the action, and the acting profile. |
| Reader | `lib/staff/__tests__/staff-work.test.ts`: counts by kind; "Nobody chosen" bucket; Measured follows the Result's current Measured by; pairs; archived profile name; pagination. |
| Access | Server action 403 without `users-staff-work`; Roles page render test: no Staff work data or panel without the key (Owner/Admin have it; a custom role with `users-roles` doesn't). |
| Look | Preview screenshots (desktop, phone) as Owner, as a shared login, and as a custom role with `users-roles` but not `users-staff-work`. |

## Out of Scope

- Staff work on Orders, Returns or Appointments (Results only, as asked).
- Rewriting existing audit rows, or backfilling who built past Results (no record exists).
- Making Measured by uneditable.
- A "never grantable" flag: the owner chose a normal key (decision 1).

## Owner decisions (2026-12-21)

1. **Who sees it:** Owner and Admin, and any custom role the owner ticks. A normal catalog key, off for custom roles on day one.
2. **What counts:** record every Staff action on a Result from now on; older Results show Measured by.
3. **Tab permissions:** build the full View/Edit PRD now, with an in-page tab registry so a tab row hides its tab, refuses its URL and never loads its data without its key.
4. **Where:** "we need to integrate this design decision into 'roles' tab, should not be a new tab but the uxui and layout should be redesigned in the roles page." The Staff work view lives inside a redesigned Roles tab.
5. **Who did the customisation (2026-12-21, later):** "just allow admin to have override to which staff does the customisation for the user for simplicity, no need to over complicate things" and "override meaning choose which [staff] does the customisation for the customer". The Result's Measured by is the one answer: Staff work counts **Measured** from it as it stands now, not from audit history. Owners and Admins can change which Staff profile it names on any Result, even after it is submitted or paid (slice 04). Switching between Staff and the customer stays locked once submitted, because that changes the measurement fee.
6. **A Result Staff finished (2026-12-21, after #700):** "keep it simple, any result staff finish can always be changed by admin only". A Result Staff finished by hand counts as finished, like a submitted one: only an Owner or Admin changes its Measured by, and they always can, between Staff profiles (slice 05).

## Further Notes

- Slices live in `issues/`. Slice 03 is built as part of the Roles redesign, slice 03 of `permissions-view-edit`.
- Slice 01 touches money paths (`request-payment`, `staff-orders/**`, `shop/orders/*/cancel`): it only adds an audit write after the existing change, but it still gets the `reviewer` subagent's check.
