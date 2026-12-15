# 01 — Glossary, ADR and data-flow docs

**Type:** AFK · **Blocked by:** — · Docs only, no product code.

Read the PRD (`../readjustment-fee-in-person-prd.md`) first. It is the decision; this slice writes
it into the places decisions live.

## Scope

- `docs/adr/0064-readjustment-fee-paid-in-person.md`: new, in the house format of ADR 0024
  (Status, Decisions, Considered options, Consequences). Records the PRD's Decisions. Considered
  and rejected: keeping Stripe Checkout as an option; setting the fee to $0; linking the Staff
  order to the booking.
- `docs/adr/0024-services-priced-in-costings.md`: a "Narrowed by ADR 0064" line in Consequences;
  do not rewrite history. Add 0064 to `docs/adr/README.md` if it lists ADRs.
- `CONTEXT.md`: **Re-adjustment**, **Complimentary re-adjustment**, **Re-adjustment booking**,
  **Cancellation refund**, **Service** and any other entry that says the fee is charged or paid at
  booking. After this slice the glossary says: the fee is paid in person at the visit, taken by
  Staff with a Staff order; a booking has a fee due when
  `complimentary = false and fee_amount > 0 and fee_order_id is null`; the cancellation refund
  applies only to a booking paid online before 2026-12-15 (one with a `fee_order_id`).
- `docs/data-flows/` pages that describe the paid re-adjustment Order or checkout route
  (`grep -il readjust docs/data-flows`).
- `.claude/PRD-service-fees-readjustment/service-fees-readjustment-prd.md`: one Status line that
  slice 08's online charge is retired by PRD `readjustment-fee-in-person`. Nothing else.
- `.claude/rules/money.md` and `.claude/rules/stock-and-orders.md`: drop
  `app/api/readjustments/checkout` if listed; keep every other path.
- Do not touch `graphify-out/`, product code, or historical PRDs other than the one line above.

## Acceptance criteria

- [ ] `grep -n "awaiting_payment\|Stripe Checkout\|paid service \*\*Order\*\*" CONTEXT.md` shows no
      sentence that describes paying the re-adjustment fee online as current behaviour (old-booking
      handling may mention it, dated).
- [ ] ADR 0064 exists and names the fee-due rule exactly as the PRD does.
- [ ] `git diff --stat` touches only Markdown under `docs/`, `CONTEXT.md` and `.claude/`.
- [ ] Brand and term rules hold: "Re-adjustment" (never "readjust" as UI copy), Mpillow.
