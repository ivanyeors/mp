# PRD: In-person customisation payment: pay in full at the counter, no hold and no Accept

Status: Draft (owner brief 2026-12-16; needs owner review before build)
ADRs: new ADR 0066 (slice 01). Amends ADR 0002 (authorize then capture), ADR 0056 (*Still not
possible*: marking a Result paid) and ADR 0057 (a Staff order build has no `result_id`).
Related: PRD `staff-orders-payment-links` (the machinery this reuses), PRD
`in-store-counter-payments` (card reader: stays in the backlog, owner 2026-12-16).
Glossary: **Result**, **Order**, **Staff order**, **Payment link**, **Authorization hold**,
**Staff assist mode**, **Paired build**, **Costings**.

## Problem

When **Staff** customise with a customer in the shop (**Staff assist mode**), the review step
takes the same **Authorization hold** an online customer gets. The customer's card is held, the
**Result** waits, the customer gets an email, opens their status page and presses Accept, and
only then is the card charged and the **Order** made. The hold protects an online customer who
pays before the team has designed their pillow. In the shop the customer watched the build and
agreed the price, so the hold and the Accept only delay the sale.

Today's review step on a Staff device has two buttons:

- **Proceed**: the card is typed into the Staff device (hold).
- **Send to customer's phone**: a QR and link the customer opens on their own phone (still a
  hold, "Nothing is charged today").

## Decision (owner, 2026-12-16)

**The hold is for a customer buying alone online. A Staff-device customisation is paid in full
at the counter, and Staff choosing how it is paid is the acceptance.**

The review step on a Staff device offers two ways to pay, and only one can be in progress:

| Button | What happens |
|---|---|
| **Pay** (primary; today's *Proceed*, renamed) | Replaces today's *Send to customer's phone* and shows the same pop-up: a QR and the **Payment link**, which is also emailed to the customer. The customer opens it on their own phone and pays the full price through Stripe (card, Apple Pay, Google Pay, PayNow). Their phone then shows a confirmation page: payment confirmed, the order number, and that the invoice has been sent to their email. The Staff device shows *Waiting for payment* and changes to *Paid* by itself. |
| **Pay in-store** | For the shop's printed QR, which pays straight into the company bank account and is not a Stripe QR, so the platform cannot see the payment. The **Order** is made and Staff are taken to its Order page. Staff check that the money has arrived, then press **Mark as paid** there. Nothing is settled, deducted or emailed before that press. |

No card is typed into the Staff device any more.

Unchanged:

- Online customers: hold, assignment, Accept, capture.
- **Partner-assisted customisation**: keeps its hold (owner: "Hold. No changes").
- **Assisted customisation** by **Assist link**: unchanged.
- *Save without purchasing*: unchanged.

## Design

**Both buttons make the same thing: an unpaid Order that carries the Result's build, settled by
the Staff order machinery.** That machinery already has everything the brief asks for: the
**Payment link** page with its QR (`/pay/[token]`), *Mark as paid* by a Stripe payment or
outside Stripe (ADR 0056), one-settlement-only between link and mark, expiry, the Audit Log and
the confirmation email. Nothing new is built for taking money.

- The fillings, cover and case Staff set on the configurator become the Order line's build
  snapshot (ADR 0057, 0058). The Order keeps `result_id`, so measurements, photos and the
  **Sleeper** stay attached.
- The price is the **Result**'s **Costings** price, including add-ons, service lines, a
  **Discount code** and shipping. Staff never type it.
- A **Paired build** (Mpillow + Mbolster) is one Order with two build lines and one payment.
- An in-store handover is marked delivered when paid, as a Result's Order is today; a shipped
  one goes to normal fulfilment.
- **Pay** opens the Order's Payment link as a dialog on the Staff device and sends the
  **Payment request** email. **Pay in-store**
  makes the Order with no link and redirects to the Order page.
- "Only one button": once one is pressed the Order exists and the review step is closed. To
  change method, Staff use the Order page, where the link and the mark already cannot both
  settle (ADR 0056).
- The **Result** shows *Awaiting payment* with a link to its Order. If the Order is cancelled or
  expires unpaid, the Result is payable again.
- **Nothing a sale normally does is skipped, whichever button is pressed.** The **Discount
  code** is applied and counted, loyalty points are earned, stock is taken, the Customer is
  updated and the confirmation email with the invoice is sent, on *Mark as paid* exactly as on a
  link payment.
- **Spending loyalty points on a customisation is new.** Today points are spent only at the
  shop checkout (`lib/points/spend.ts`); a Result's hold and a Staff order take a Discount code
  but not points. Slice 06 adds *Use points* to the Staff review step, with the shop checkout's
  allowance rules, taken when the Order is paid and released if it is cancelled or expires.
- **The customer's confirmation page** is the pay page's paid state (`/pay/[token]`), which
  exists. Slice 03 adds the line that the invoice was sent to their email and a link to view it.
- Permission to mark paid: `orders`, as on any Staff order.

## Non-goals

- Card reader at the counter (PRD `in-store-counter-payments`, backlog).
- Refunds: nothing new. A payment marked paid outside Stripe is refunded by hand and recorded,
  as ADR 0056 already says.
- Any change for partners or online customers.
- Typing an amount.

## Risks

| Risk | Mitigation |
|---|---|
| A Result's Order and a Staff order are written by different code. Something only the Result path does is lost (Sleepers, handover delivered stamp, discount count, paired lines, loyalty points). | Slice 02 lists every step `accept` runs and has a test per step on the new path. Money change: `reviewer` subagent on the diff. |
| An Order now exists before it is paid, against the glossary rule that a Result becomes an Order after payment. | ADR 0066 states the exception and its scope: Staff-device customisations only. Unpaid Orders are already excluded from Sales and stock. |
| Staff mark paid without the customer having paid. | Same control as Staff orders: Audit Log with who and how. The owner accepted this for Staff orders (ADR 0056). |
| Result left in limbo when its unpaid Order is cancelled. | Statechart in slice 02 (Result × Order states), with the cancelled and expired paths checked. |

## Success criteria

- From the Staff review step, a sample customisation reaches a paid Order by **Pay** with no
  hold, no assignment step and no Accept, and the Staff device shows *Paid* without a refresh.
- From **Pay in-store**, Staff land on the Order page and *Mark as paid* settles it once.
- A guest or partner on the same configurator still gets the hold.
- After paying, the customer's phone shows payment confirmed and that the invoice was emailed.
- An in-person Order with a Discount code and points spent charges the same total the shop
  checkout would, by either button.
- No path settles one customisation twice.
