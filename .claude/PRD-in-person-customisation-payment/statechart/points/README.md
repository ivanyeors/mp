# Statechart: points on the pay page of an in-person Order (slice 06)

TLA+ model of points used on an in-person Order's pay page (ADR 0066) against
the Payment link's Checkout, Mark as paid, cancel, link expiry and any caller
of `release_points` (the failed-payment webhook, the daily sweep). Two Apply
presses race each other, the customer's Pay button and Staff's Mark as paid.

- `PayPagePoints.tla`: the model; each action names the code it stands for.
- `Fixed.cfg`, `report.md`: the code as built, two presses, up to three
  Checkouts, failed and delayed payments. Every rule holds (429,106 states).
- `Chart.cfg`, `chart.mmd`, `report-Chart.md`: the same with one person acting
  at a time and no failed or delayed payments, small enough to draw. Every
  rule holds. The other variants below leave delayed payments out too, except
  `NoPaymentProof`.
- `NoTotalGuard.cfg`, `NoExpireFirst.cfg`, `NoCancelledOnly.cfg` and their
  reports: without the `total = read` guard on the Checkout claim and Mark as
  paid, without closing the open Checkout before points go on, or with
  `release_points` releasing once the link expires (an early draft) rather
  than only once the Order is cancelled. Each breaks a rule.
- `NoPaymentProof.cfg`, `report-NoPaymentProof.md`: a complete, unpaid
  Checkout judged closed from the Order's `payment_failed` (round two's
  rule) instead of from its own payment. A processing payment after an earlier
  failure then settles against a repriced total: `NoStaleCheckoutPaid` breaks.
- `NoAmountCheck.cfg`, `NoReturnedGuard.cfg`: without the open-Checkout amount
  check, or without Mark as paid refusing an Order whose points went back.
  Every rule still holds: they back up the guards above.

Rules: no double spend, no double release, never settled at an amount other
than the Order's total, a Checkout made before points is never paid, a paid
discount keeps its points spent, settled once, no money arrives on an Order
already paid or cancelled (`NoStrayMoney`).

Not modelled: the shop checkout's own points, a partner, the minimum and cap
(`supabase/tests/in-person-points/`), a crash between Stripe expire and the
database write. The Staff status PATCH to cancelled closes the Checkout first,
as the cancel route does, so it is the model's cancel. A delayed payment
(PayNow, bank debit) is modelled (`Delayed`): paying leaves the Checkout
complete but unpaid while it processes, then it succeeds or fails. A complete,
unpaid Checkout is closed only once its own payment has failed; a processing
one is a live Checkout that holds the Order, even on an Order an earlier
payment left `payment_failed`.

Run again, from this folder:

```bash
sh ../../../skills/statechart/scripts/statechart PayPagePoints.tla --config Fixed.cfg --view view.mjs --out /tmp/out-points
sh ../../../skills/statechart/scripts/statechart PayPagePoints.tla --config Chart.cfg --view view.mjs --out /tmp/out-points-chart
```
