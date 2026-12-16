# 07: Reminders while waiting on the customer

Parent: `../results-vs-orders-prd.md`, section "Reminders while waiting on the customer".
Type: AFK. Blocked by: none (the row text needs 04). Touches `supabase/` and a payment email:
owner review. Files: `lib/payment-reminders/`, `app/api/cron/results-sla/route.ts`,
`lib/staff-orders/` (link, expire), `lib/email/registry.ts`, `lib/email/results.ts`.

## What exists (audit, 2026-12-16)
- `planPaymentReminder` reminds an `assigned` Result with an email: first after
  `firstDelayDays` (3), then every `intervalDays` (3), at most `maxReminders` (3), never at or
  after the hold's end. Template `results.balance_due`. A companion is skipped; the anchor's
  email carries both amounts.
- `nextReminderDue` returns nothing when the due time is at or past the hold's end, so a build
  assigned 4 or more days into a 7-day hold is never reminded.
- An unpaid Payment link (`order_payment_links`, 7 days, `PAY_LINK_LIFETIME_DAYS`) has no
  reminder. `expireStaffOrderLinks` only expires it.

## Build
- **Last-day reminder** in the planner: due 24 hours before `notAfter`, skipped if a reminder
  went out in the 24 hours before it, and not counted against `maxReminders`. Sent once
  (a stored stamp, not derived from the count). No `notAfter` (an **Assisted customisation**
  with no hold), no last-day reminder: the usual three still apply.
- **Payment link reminders**: the same planner for an unpaid, unexpired Payment link, with
  `assignedAt` = when the link was made and `notAfter` = `expires_at`. Counter and stamps on
  `order_payment_links`. A new template, *Payment link reminder*, with the order summary and
  the **Pay** button, registered under Email templates. *Resend* from the Order page and a
  renewed link start the count again.
- Nothing is sent once the Order is paid or cancelled, the link expired, or for an Order with
  no link (**Pay in-store**).
- The reminder settings already on the settings page apply to both; say so in their help text.
- The list query returns each row's reminder count, last sent time and next due time, for
  slice 04's row text: "Reminder 1 of 3 sent · next in 2 days", "Last-day reminder sent", "No
  email: cannot be reminded".
- Both stay transactional (covered by `transactional-no-unsubscribe.test.ts`).

## Acceptance
- Planner tests: assigned on day 5 of 7 gets exactly one reminder, on the last day; assigned on
  day 0 gets the usual ones and no extra within 24 hours of the previous; nothing after the end;
  nothing when disabled.
- Tests: no reminder for a paid, accepted, declined, cancelled or expired Result or Order; a
  run that sends but fails to save the counter is reported, as today.
- Preview of both emails, and the *Waiting on customer* tab with reminder text.
