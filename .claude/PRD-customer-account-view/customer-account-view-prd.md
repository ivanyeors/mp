# PRD — One account view: every Result, Order and person on a Customer

**Status:** slice 01 in progress, the rest specified (2026-12-18).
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
   The link popup asks *Who is this for?* when the account has more than one person on it (see
   Open questions 1).
3. **The account holder sees every linked Result and person.** Staff can unlink a Result linked by
   mistake.
4. **Each Result keeps its own status** (To do, Waiting on customer, Done, Dropped, Archived), shown
   on the account, and Staff can act on it from there.
5. **Separate Orders grouped under one account is enough.** One checkout does not carry several
   people's Results.

## Slices

See [`issues/README.md`](issues/README.md).

## Open questions

1. **When *Who is this for?* is asked.** The owner said "as long as the linked account is more than
   1 sleeper". Read as: asked when the account already has a Sleeper (the holder plus one more), and
   also when the Result's name is not the account holder's, so a first other person can be named.
   Otherwise the Result is the holder's and nothing is asked.
2. **Unlinking after payment.** Unlinking a Result that is on an Order would also have to move the
   Order and its Points. Default: Unlink is refused once the Result is on an Order.
3. **The original person's Continue link.** A guest who typed their own email keeps the **Result
   access token** in their Continue link, so they stay an **Owner** of the Result after it joins
   another account. Default: keep it; they are the person measured.
4. **Moving a whole Customer into another account.** Linking moves one Result. Moving another
   Customer's every Result, Order and Point into an account is a merge, not in this PRD.
