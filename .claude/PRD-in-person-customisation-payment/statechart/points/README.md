# Statechart: points on the pay page of an in-person Order (slice 06)

TLA+ model of points used on an in-person Order's pay page (ADR 0066) against
the Payment link's Checkout, Mark as paid, cancel, link expiry and any caller
of `release_points` (the failed-payment webhook, the daily sweep). Two Apply
presses race each other, the customer's Pay button and Staff's Mark as paid.

- `PayPagePoints.tla`: the model; each action names the code it stands for.
- `Fixed.cfg`, `report.md`: the code as built, two presses and up to three
  Checkouts. Every rule holds (139,508 states).
- `Chart.cfg`, `chart.mmd`, `report-Chart.md`: the same with one person acting
  at a time, small enough to draw. Every rule holds.
- `NoTotalGuard.cfg`, `NoExpireFirst.cfg`, `NoCancelledOnly.cfg` and their
  reports: without the `total = read` guard on the Checkout claim and Mark as
  paid, without closing the open Checkout before points go on, or with
  `release_points` releasing once the link expires (an early draft) rather
  than only once the Order is cancelled. Each breaks a rule.
- `NoAmountCheck.cfg`, `NoReturnedGuard.cfg`: without the open-Checkout amount
  check, or without Mark as paid refusing an Order whose points went back.
  Every rule still holds: they back up the guards above.

Rules: no double spend, no double release, never settled at an amount other
than the Order's total, a Checkout made before points is never paid, a paid
discount keeps its points spent, settled once.

Not modelled: the shop checkout's own points, a partner, the minimum and cap
(`supabase/tests/in-person-points/`), a crash between Stripe expire and the
database write. The Staff status PATCH to cancelled closes the Checkout first,
as the cancel route does, so it is the model's cancel. A delayed payment
(PayNow) that fails leaves its Checkout complete but unpaid; the code treats
it as closed (`lib/stripe/close-checkout.ts`), so it is the model's closed
Checkout.

Run again, from this folder:

```bash
sh ../../../skills/statechart/scripts/statechart PayPagePoints.tla --config Fixed.cfg --view view.mjs --out /tmp/out-points
sh ../../../skills/statechart/scripts/statechart PayPagePoints.tla --config Chart.cfg --view view.mjs --out /tmp/out-points-chart
```
