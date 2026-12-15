# 03 — Staff see the fee to collect

**Type:** AFK · **Blocked by:** 02 · **Money path:** reads only; no route here moves money.

Read the PRD and slice 02. Fee due at the visit means
`complimentary = false and fee_amount > 0 and fee_order_id is null`. Put that rule in one exported
function beside the other re-adjustment rules (e.g. `feeDueAtVisit` in
`lib/readjustment/eligibility.ts`; reuse it if slice 02 already added one) with a test.

## Scope

- `components/settings/readjustment-panel.tsx`: three money states instead of two.
  Complimentary → badge as today. `fee_order_id` set → "Paid SGD x · Order #n" as today.
  Fee due → "Collect SGD x at the visit" (prominent, not muted), with a link to create a Staff
  order (find the route with `.claude/skills/preview/preview map staff order`) and one line
  telling Staff to add the Re-adjustment service there. Today this state wrongly reads "Paid".
- The cancelled-state hint "Refund from the Order…" shows only when `fee_order_id` is set.
- `STATUS_LABEL` keeps the old statuses (old rows).
- Every other Admin Panel surface that renders a re-adjustment booking's money: check each and
  fix any that says "Paid" or implies a refund for a fee-due booking:
  `components/settings/appointments-calendar.tsx`, `components/settings/appointments-settings-sheet.tsx`,
  `lib/crm/timeline/sources/readjustments.ts`, `app/[lang]/settings/customers/[id]/*`,
  `app/api/settings/appointments/route.ts`, `app/api/settings/readjustments/[id]/route.ts`
  (its cancel action must not attempt or announce a refund for a booking with no `fee_order_id`;
  prove it with a test), Telegram alerts sent on cancel.
- `app/[lang]/settings/costings/services/*` and `app/[lang]/settings/costings/save/route.ts`:
  the Re-adjustment fee's helper text says it is the amount quoted at booking and collected in
  person at the visit, not charged online. Keep the fee editable and keep validation as is.
- `lib/admin-docs/*` pages that explain the paid re-adjustment to Staff.
- `company/manual.md` and `company/agents/fin.md` only where they state the fee is paid online.

## Acceptance criteria

- [ ] `feeDueAtVisit` test: true for (not complimentary, fee 30, no order); false for
      complimentary, for fee 0, and for a booking with `fee_order_id`.
- [ ] Panel render test: a fee-due booking shows "Collect" with the amount and no "Paid"; a
      paid-online booking still shows "Paid" and its order link; a complimentary one its badge.
- [ ] Cancel test: Staff cancelling a fee-due booking calls no Stripe refund and sends no refund
      email; cancelling a paid-online booking behaves exactly as before (existing tests untouched
      and green).
- [ ] Preview screenshots, desktop and phone, of the appointment calendar with a fee-due
      re-adjustment open, and of Costings → Service fees.
- [ ] `git diff` on `lib/readjustment/refund.ts` and `app/api/stripe/webhook` is empty.
- [ ] Lint, `tsc --noEmit`, touched tests and `pnpm checks` on changed files pass; lint baseline does not grow.
