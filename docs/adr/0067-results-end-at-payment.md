# A Result's status ends at payment; the Order owns everything after

Status: Proposed (owner brief 2026-12-16, owner decisions 2026-12-17; PRD `results-vs-orders`).
The decisions are the owner's; the record waits for the owner to read it.

Amends ADR 0066 (a Staff-device **Result** shows *Awaiting payment*: it now reads *Waiting on
customer* while its Payment link is unpaid and *To do* while a **Pay in-store** Order waits for
*Mark as paid*). Builds on ADR 0002 (hold, assignment, Accept), ADR 0050 (**Draft reminder**)
and ADR 0051 (a customisation's email finds its **Customer**).

## Context

The Results page had eight tabs: *Needs assign*, *Awaiting customer*, *To build*, *Shipped*,
*Stuck*, *Unfinished*, *Closed*, *Archived*. They were the database's stages, not what Staff need
to know:

- *To build* and *Shipped* showed an **Order**'s status a second time, so two pages answered
  "where is this pillow" and could be read differently.
- A customer who left was spread over *Unfinished*, *Stuck* ("Awaiting card", "Measurement
  only") and *Closed* (declined, expired, cancelled), and the red *Stuck* count mixed them with
  real money problems.
- Nothing let marketing reach a customer who started a customisation and did not buy.
- A Staff-device customisation (ADR 0066) is never assigned or accepted, yet landed in *To
  build*, *Shipped* or *Closed* depending on its Order.

## Decision

**Results is the customisation up to payment. Orders is everything after payment** (owner,
2026-12-16).

- A **Result**'s status answers one question: was it paid, is it still on its way to being
  paid, or did the customer leave. Building, collection, shipping and delivery are the
  **Order**'s status and show on the Orders page only. A paid Result reads *Done* and links to
  its Order, showing the Order's own status word for word, never a second status kept by
  Results.
- Results groups by whose turn it is, in this order:

  | Tab | Holds |
  |---|---|
  | **To do** | What waits on Staff: a build to assign, an in-store Order to *Mark as paid*, a Result whose payment did not complete. The only tab with a red count; the sidebar badge equals it. |
  | **Waiting on customer** | What waits on the customer: Accept or a Balance payment on an assigned build, an unpaid Payment link. |
  | **Done** | Paid. |
  | **Dropped** | Not paid: a **Dropped Result**, each with its reason. Online: stopped before the card step ("Stopped at …"), left at the card step, declined, hold expired, cancelled. In store: measured or customised and left ("Stopped at …"), *Save without purchasing* ("Saved, not bought"), or a **Pay** / **Pay in-store** Order cancelled or expired unpaid ("Did not pay"). |
  | **Archived** | An **Archived Result**, unchanged. |

- A customisation that was not paid is kept, never deleted, reads *Dropped*, and can be reached
  by marketing through the email it carries, by a Customers-list filter saved as a **Segment**
  and used as an **Audience**. Dropped Results get no new automatic email and no new send path:
  reaching them is a campaign Staff choose to send, and automatic **Draft reminders** stay as ADR
  0050 has them.
- *Waiting on customer* is reminded by email, by itself, until its hold or link ends (owner,
  2026-12-16). Two transactional reminders are added to the existing *Payment reminder*: a
  **last-day reminder** 24 hours before the hold or link ends (unless one went in the 24 hours
  before, and even when the usual count is used up or never came due), and a **Payment link
  reminder** on the same schedule for every unpaid Payment link, measured from when the link was
  made. Both stop when the customer pays, accepts or declines, when Staff cancel, and when the
  hold or link ends. A **Pay in-store** Order waits on Staff and gets none.
- The stage engine keeps computing what it does; only the grouping and the labels change. No
  Result or Order status changes and no money moves.

### Owner decisions (2026-12-17)

1. **Declined, hold expired and cancelled read as *Dropped*,** each with its reason, and the
   reason can be chosen in the Customers filter.
2. **A campaign may reach a Customer whose Dropped Result Staff measured,** when they have
   **Marketing consent** (expected to be rare). Automatic **Draft reminders** still never go to
   them (ADR 0050).
3. **A paid Result is *Done*; a Result with no completed payment stays in *To do*.** "Order
   needs attention" is shown on Orders, and the Orders sidebar entry carries its count.
4. **The Orders sidebar count is paid Orders that need attention,** and nothing else. An unpaid
   Order is never in it: an in-store Order waiting for *Mark as paid* is counted on Results
   (*To do*), since its Result is unpaid.

   Amended 2026-12-18: each sidebar entry carries one count, on the brand gradient as the
   primary button, with white figures. **Orders** counts every Order from *Pending* to *Shipped*
   (pending, confirmed, processing, shipped), so Staff can follow orders as they move, and links to
   `/settings/orders?status=in_progress` (the *Pending to Shipped* status filter). **Results**
   counts *To do* plus *Waiting on customer*, and links to Results. The paid needs-attention count
   leaves the sidebar; the flag and its filter stay on Orders.

### Money taken, Result not settled (owner, 2026-12-17; slice 08)

The tabs exposed Results that took the customer's money and never reached *Done*: Accept captured
the hold and then failed before the Order, or made the Order and failed before linking it.

5. **After a capture, a Result is never handed back to the customer.** A failure once money may
   have been taken (the hold captured or found captured, a Balance payment paid, or a capture whose
   outcome Stripe cannot confirm) leaves the Result `accepted`, with no finished Order:
   *To do*, "Accept interrupted". It is not returned to *Waiting on customer*, reminded, expired or
   sent the unpaid expiry email. The `results-sla` job reads the hold before expiring an `assigned`
   Result and moves one whose hold was captured to `accepted` instead. A failure before the capture
   hands the Result back as before.
6. **Staff finish it with *Finish this Order*** on the Result page (Results permission). It reads
   the payment and never captures. Nothing taken: the Result goes back to *Waiting on customer*.
   A Balance payment taken while the hold can still be captured: refused, for Staff to capture the
   hold in Stripe and press again. A Balance payment taken while the hold is gone (cancelled or
   expired at Stripe): no Order can be made, so the Result goes back to *assigned*, keeping the
   Balance record so it is not reminded or expired, and Staff refund the Balance in Stripe and then
   cancel the Result (cancelling does not refund). An Order already carries the payment: Finish completes whatever Accept
   left undone and links the Result. Otherwise the Order is made by
   the same code as Accept, once, however many times it is pressed. The finished Result is *Done*
   and its Order is under *Custom builds*. The job does not finish Orders by itself, so none is
   made with nobody watching.

## Considered options

- **Keep the eight stage tabs and relabel them.** Rejected: *To build* and *Shipped* would still
  repeat Orders, and a customer who left would still be in three places.
- **Treat *Lead* as the Dropped list.** Rejected: *Lead* also holds people who only signed up or
  were imported; a past buyer who drops a second customisation stays *New* or *Loyal*; someone
  who unsubscribed reads *Lost*; a Result with no email has no Customer. A filter is still
  needed.
- **Keep the customer's own retry as the fix after a capture** and add a "payment taken" stamp
  the job and the row read. Rejected (decision 5): it needs a new column, and the customer may
  never come back.
- **Let the job finish the Order by itself.** Rejected (decision 6): it would create Orders with
  nobody watching.
- **Keep "Order needs attention" on Results for paid Results.** Rejected (decision 3): a paid
  Result's problems are the Order's, and showing them on both pages is the duplication this
  record removes.

## Consequences

- Orders must answer what *To build* and *Shipped* answered before they leave Results: a *Custom
  builds* filter, the build spec on a custom Order's row, a link back to the Result, the "Order
  needs attention" flag with a filter, and a red sidebar count (PRD slice 02, before slice 03
  removes the tabs).
- Every Result is in exactly one of To do, Waiting on customer, Done, Dropped or Archived, with a
  test per stage and per problem reason (slice 03).
- A Dropped Result that moves again (the customer continues, Staff press **Pay**) leaves
  *Dropped* by itself. Amended 2026-12-19 (owner): *Save assignment* is not such a move. It saves
  the build and its price, and the Result stays on *Dropped* with its reason and is not emailed.
  *Request payment* moves it to *Waiting on customer* and emails the build; a **Paired build**
  goes once both builds are saved, both at once. Request payment on either build of a pair, one
  already on *Waiting on customer* included, is refused while the other is still held, so the
  customer is never emailed one build of two. A Result left at the card step with a saved build
  is not expired by the 7-day card-step sweep: it stays on *Dropped* until Staff press *Request
  payment*, **Pay** or *Cancel result*.
- The glossary gains **Dropped Result**; **Result**, **Draft Result** and **Archived Result** no
  longer name the old tabs.
