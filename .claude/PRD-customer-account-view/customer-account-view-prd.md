# PRD — One account view: every Result, Order and person on a Customer

**Status:** slice 01 in progress, the rest specified; open questions answered (2026-12-18).
**Issue:** not filed. Each slice is a file under [`issues/`](issues/README.md).
**Owner request (2026-12-18):** "for dropped results, create a feature under the menu dropdown list
to allow me to link dropped orders with a existing customer or new customer (reuse our UI that's
from create order popup)", then: "ideally we should seamless integrate the order/ multiple orders in
that account for staff to view, e.g I should be able to see the original's buyer's order or other
purchases but different person in the same order which we can also see the other person's images as
well".
**Builds on:** ADR 0051 (every customisation email is a Customer; the Result's Customer panel),
ADR 0065 (Sleepers), ADR 0067 (Results by whose turn it is, Dropped Results), ADR 0042 (Fitting
records), `PRD-sleepers`, `PRD-results-to-customer`.

## Problem statement

1. **A Dropped Result with nobody on it cannot be followed up.** Most Dropped Drafts were taken on
   a Staff device with no email. Linking one to a Customer means opening it, then the Customer
   panel, one at a time.
2. **A Dropped Result is often a family member's.** A wife measured beside her husband has her own
   Result. Today it can only be linked to a Customer whose email it carries (ADR 0051 f), so it
   cannot join the husband's account.
3. **Staff cannot see an account whole.** Orders, Results, people (Sleepers), fittings and photos
   are spread over the Customer page's cards, the Order page and the Result page. From one of them,
   Staff cannot see the rest of the account.

## Owner decisions (2026-12-18)

1. **Linking puts the Result in that account, whoever it is for.** Its email, details and Points
   go to the account it is linked to. For a Dropped Result this replaces ADR 0051 (f): Staff may
   link it to any account, even when it carries another email.
2. **The person on a linked Result is a Sleeper of that account**, unless it is the account holder.
   The link popup asks *Who is this for?* only when the account has more than one person on it
   (the holder and at least one Sleeper), with the configurator's choices: the holder, each
   Sleeper, someone else. An account with the holder alone is not asked, and the Result is the
   holder's.
3. **The account holder sees every linked Result and person**, the sizing photos included. Staff
   can unlink a Result linked by mistake, even once it is paid: the Points its Order earned the
   account are taken back.
4. **Each Result keeps its own status** (To do, Waiting on customer, Done, Dropped, Archived), shown
   on the account, and Staff can act on it from there.
5. **Separate Orders grouped under one account is enough.** One checkout does not carry several
   people's Results.

## Slices

See [`issues/README.md`](issues/README.md).

## Answered (owner, 2026-12-18)

1. **When *Who is this for?* is asked:** "more than 1 sleeper, then have to ask, like our current
   designs". Asked when the account holds the holder and at least one Sleeper; never otherwise.
2. **Unlinking after payment:** allowed, "unlinked results that has a paid/completed order should
   also remove the points as well". See slice 02.
3. **The original person's Continue link:** they keep it, and stay an **Owner** of the Result: the
   **Result access token** is not changed. On a **Draft Result** the link gave the account's email,
   it opens with an empty email box, and on any Result the link gave it, held, assigned or paid,
   the status page, finish link and card pages leave it out, and the Result's phone with it, so the
   account holder's email and phone are never shown to the other person; a Result whose email was
   its own before the link shows it as before (owner, 2026-12-18, "Option A"; the phone,
   orchestrator, 2026-12-18). What they can take back is anything not yet card-held or paid for:
   a Draft, by typing their own email and saving (it leaves the account, Staff's *Who is this
   for?* answer is dropped, and so is a phone the link filled in), or a hold whose card step never
   finished, by their own new hold with their own email. Once a card is held or it is paid, it
   stays with the account, and the Continue link no longer opens it (orchestrator's wording,
   2026-12-18).
4. **The holder sees another person's sizing photos:** "yes of course as long as the result is
   linked". See slice 05.
5. **Moving a whole Customer into another account:** "no need to build this yet". Out of scope.
6. **Where things go on Unlink:** "order goes back to the person whose email was on the Result
   before the link for sure; if results no email, move it back to dropped without linking
   anything", and "when an order is created from that results, they should stick together, when an
   order is created a mandatory email is required so it should be linked together". A Result and
   its Order always move as one. See slice 02.

## Open questions

None. A paid Result always has an email (owner, 2026-12-18: "it's impossible for a paid result
not to have email"). One that got its email only from the link has no earlier email to go back to,
so it stays with its Order where it was paid (slice 02).
