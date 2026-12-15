# 04 — Account: *Who is this for?* on orders, a pillow card per person

**Issue:** not filed
**Type:** AFK
**Status:** specified, not started
**Blocked by:** 02
**Labels:** `enhancement`, `area:storefront`

## Goal

A signed-in Customer says who each pillow and bolster is for, and what they say shows on their
Profile and on the Customer page.

## What to build

- `/account/orders/[orderNumber]`: under each pillow and bolster unit of a paid Order that they
  still have, *Who is this for?* with *Me*, each Sleeper already on the account, and *Someone
  else* (a "Name or nickname" field), and a **Save** button. Choosing an option writes nothing;
  only Save does. A unit Staff or the configurator already named opens filled in and still needs
  Save. A saved unit shows *For <name>*, *Change* and *Remove*.
- *Remove* shows the unit unanswered again to the Customer and sets `removed_at`; the Sleeper on
  the row is kept for Staff. Saving again clears `removed_at`. On the Profile a removed unit's
  pillow shows on the Customer's own card (owner, 2026-12-15).
- `/account/orders` and `/account`: a line saying how many pillows and bolsters still need a
  name, linking to the first such order.
- One server action, the only writer for the Customer: it checks the Order is the caller's and
  paid, the unit exists and is not returned, and the name's length; it creates the Sleeper when
  the name is new for this account (matching without regard to case); `answered_by = 'customer'`.
- `/account` Profile: one pillow card per person whose pillow passes ADR 0042 k's rule, titled
  with the name. Bolsters listed under the person.
- Copy follows `docs/marketing-page/persona.md`. No word "Sleeper".
- The points line is slice 05: this slice ships without it.

## Acceptance criteria

- [ ] Action tests: another Customer's order is refused; an unpaid order is refused; a returned
      unit is refused; "mum" and "Mum " are one Sleeper; an empty name is refused.
- [ ] Test: choosing an option without Save writes nothing.
- [ ] Test: after Remove, the row still holds the last saved Sleeper and the Customer page still
      shows it.
- [ ] A line of quantity 2 asks twice, and after one unit is returned asks once.
- [ ] The answer shows on the Customer page (slice 03's card) without a Staff step.
- [ ] `preview shoot /account /account/orders` and one order, desktop and phone, read and sent
      to the owner.
