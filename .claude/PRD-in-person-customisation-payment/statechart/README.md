# Statechart: in-person customisation, Result x Order (slice 02)

TLA+ model of a Staff-device customisation paid at the counter (ADR 0066)
against the card-hold path it replaces, with two racing Pay presses, link
payment, Mark as paid, cancel or expiry, and the manual status change and
re-open on the Order page and Mark as shipped on an unpaid Order.

- `InPersonPay.tla`: the model; each action names the code it stands for.
- `Fixed.cfg` and `report.md`, `chart.mmd`: the code as built. Every rule holds.
- `NoStatusGuard.cfg`, `NoTrigger.cfg`, `NoGuard.cfg` and their reports: the
  same model without the Order-page status guard, the database trigger, or the
  claim guard. Each breaks a rule, which shows the guard is needed.

Not modelled here: points (see `points/`), partner details, a crash in the middle of settlement, a
link paid on an already-cancelled Order (flagged `paid_while_closed`), more
than two presses.

Run again, from this folder:

```bash
sh ../../skills/statechart/scripts/statechart InPersonPay.tla --config Fixed.cfg --view view.mjs --out /tmp/out-fixed
```
