# 02 — Book without paying: one route, fee shown as due in person

**Type:** AFK · **Blocked by:** — · **Money path:** yes (`.claude/rules/money.md`)

Read the PRD (`../readjustment-fee-in-person-prd.md`), ADR 0024, and `CONTEXT.md` entries
**Re-adjustment**, **Complimentary re-adjustment**, **Re-adjustment booking**.

## Goal

A signed-in customer picks a Basic Mpillow (or "not listed"), a slot, and books. No Stripe page.
The booking is `booked` at once with a calendar event, and every screen on the way says the fee
amount and that it is paid in person at the visit.

## Scope

### `POST /api/readjustments/book`

- Stops refusing a non-complimentary quote (today 409 `not_complimentary`). It books it:
  `complimentary = false`, `complimentary_seq = null`, `fee_amount = quote.fee`,
  `fee_order_id = null`, `status = 'booked'`.
- The fee comes from the server-side quote only. An amount in the request body is ignored.
- A complimentary or $0 visit is stored exactly as today (`fee_amount = 0`).
- Calendar event notes (`bookingNotes` in `lib/readjustment/request.ts`) gain a fee-due kind,
  e.g. "Fee SGD 30.00, to be paid in person at the visit", for platform and "not listed"
  purchases. The customer is a guest on that event, so it reads for them as well as Staff.
- Everything else (sign-in, rate limit, slot check, consent, the 23505 free-visit race, the
  cancel-on-calendar-failure tail) unchanged.

### Delete the online charge for new bookings

- Delete `app/api/readjustments/checkout/` (route and tests) and
  `createReadjustmentCheckoutSession` with its now-unused constants and imports.
- Keep `finalizeReadjustmentBooking`, `expireReadjustmentBooking` and the Stripe webhook's
  re-adjustment branch byte-for-byte in behaviour: a Checkout Session opened before the release
  can still be paid, and old paid bookings still settle. `app/api/stripe/webhook/route.ts`,
  `lib/readjustment/refund.ts`, the ledger and inventory code have **zero diff**.
- Remove anything left that only the deleted route used (rate-limit bucket names, error-text
  checks such as `lib/stripe/customer-error-text.check.ts` entries, graph of imports). Do not
  remove the `awaiting_payment`, `expired` or `needs_reschedule` statuses: old rows carry them.

### Customer booking UI

- `components/slide-in-pages/booking-flow.tsx`: always posts to `/api/readjustments/book`; no
  redirect to a payment URL; the summary shows, for a fee visit, the amount with "paid in person
  at your visit"; the submit button books (same label as a free visit, or one that names no
  payment). Remove `payAndBook` and any "you'll be taken to payment" hint.
- `components/slide-in-pages/readjustment-purchase-picker.tsx` and `lib/readjustment/format.ts`
  (`quoteBadge`): fee badges say the fee is paid in person, for listed purchases in each reason
  (`not_premium`, `free_visit_used`, `window_ended`, `no_free_visits`) and for "not listed".
- `app/[lang]/appointments/confirmed/page.tsx` (and `app/[lang]/appointments/page.tsx` if it
  mentions payment): a fee visit shows "Booked" with the fee due in person. The
  "Confirming your payment…" polling and "Paid" wording stay only for a booking that has a
  `fee_order_id`; a new booking never shows them.
- `lib/appointments/my-bookings.ts` and the surface that lists a customer's bookings: a fee-due
  visit shows the amount due in person, if that surface shows price at all today.
- Strings: `slides.bookAppointment.*` and the confirmed page's keys in
  `lib/i18n/messages/types.ts`, `en-US.ts`, `zh-CN.ts`. Both locales. Leave every other key alone
  (slice 04 owns them).
- `.claude/skills/preview/fixtures/` updated so preview shows a fee-due purchase and a
  complimentary one in the picker.

## Acceptance criteria

- [ ] Route test: a Basic purchase books → 200, one `readjustment_bookings` row `booked`,
      `complimentary false`, `fee_amount` = the service price, `fee_order_id null`, calendar event
      created with the fee-due note, **no `orders` row and no Stripe call**.
- [ ] Route test: "not listed" books the same way with `purchase_source = 'unlisted'`.
- [ ] Route test: a body carrying `fee_amount: 0` or `amount: 1` for a fee visit still stores the
      server's fee.
- [ ] Route test: a complimentary visit is stored as before (`complimentary true`, seq set,
      `fee_amount 0`); the free-visit race still returns `free_visit_taken`.
- [ ] `app/api/readjustments/checkout` no longer exists; `grep -rn "readjustments/checkout\|createReadjustmentCheckoutSession\|payAndBook" app components lib` is empty.
- [ ] `git diff main -- app/api/stripe/webhook lib/readjustment/refund.ts lib/ecommerce/inventory-deduction.ts` is empty, and the existing webhook, refund, cancel-refund and visit-day-fee tests pass untouched.
- [ ] A test on `quoteBadge` (or the picker) fails if a fee badge drops the "in person" wording, in both locales.
- [ ] Preview screenshots, desktop and phone, of `/appointments?type=readjustment` with a fee-due
      purchase selected through to the summary, and of the confirmed page for a fee-due booking.
      No "pay" button anywhere.
- [ ] `pnpm lint`, `pnpm exec tsc --noEmit`, the touched tests and `pnpm checks` on changed files pass. `eslint-suppressions.json` does not grow.
