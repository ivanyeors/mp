# 02 — The link popup's *Paid in store* option, and *Record in-store payment…* in the row menus

**Issue:** not filed
**Type:** AFK
**Status:** built
**Blocked by:** 01
**Labels:** `enhancement`, `area:admin`

## Goal

Staff record an in-store payment where they meet the Dropped Result: while linking it to a
Customer, or from its row menu when it is already the right customer's.

## What to build

- **Link popup, confirm step.** For a Result whose every build reads *Did not pay* or *Saved, not
  bought* (an Assisted one included: Staff judge whether its customer paid at the counter), and Staff
  holding `orders`, a box under the marketing box: *They paid in store: record a
  paid order*. Ticked, it reads slice 01's GET and shows:
  - the total and the date it will be dated ("Dated 12 Dec 2026, when the customisation was
    made");
  - *Collected at* with our studios (no choice shown when there is one);
  - *How it was paid*, the Order page's fields (`PaidHowFields`);
  - *Don't email a receipt*;
  - what happens: stock is taken, the Order earns Points for the account, and it is handed over.
  The button reads *Link and record payment*. It links first, then records. A refusal or failure of
  the record leaves the link in place and says so, with the Order to open when one was made.
- **Row menus.** *Record in-store payment…* on the Results list (Dropped rows, and archived ones
  that read *Did not pay* or *Saved, not bought*) and on the Customer page's Results, for a Result
  with an email, with `orders`. It opens the same fields in their own popup, saying whose account
  the Order goes to.
- The row updates by itself: the Results list moves it to *Done*, the Customer page refreshes.

## Acceptance criteria

- [x] Dialog tests: no box without `orders` or for another Dropped reason; ticking it reads the
      quote; *Link and record payment* sends the link, then the record with the method, studio and
      `sendReceipt`; nothing is recorded when the link is refused; a refused record keeps the link.
- [x] Row menu tests: the item only on *Did not pay* and *Saved, not bought* with an email and
      `orders`, on an Assisted *Did not pay*, and on an archived one; not on an Assisted one still
      waiting for its customer to finish, which is not Dropped.
- [x] `preview shoot` of the confirm step with the box ticked and of the row-menu popup, desktop
      and phone.
