# PRD: In-person customisation payment: pay in full at the counter, no hold and no Accept

Status: Built, signed off and promoted to production (owner, 2026-12-17). Spending points on the pay
page stays off until the owner sets the notice date (Settings, Discounts, Points card).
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
- How the customer gets it is chosen on the review step (owner, 2026-12-16). One choice
  covers both builds of a **Paired build**:

  | Choice | What it means | At payment (link or *Mark as paid*) |
  |---|---|---|
  | **Self-collect** (default) | The customer takes it at the counter. No address form, no shipping charge. Saved as a **Self-collect** address at the Staff member's studio, with the customer as recipient. | Stock is taken. If the build could be made from stock when the Order was made, the Order is *delivered* at the paid time, with no label. A **Pre-order** (short stock then) is *confirmed* and waits; Staff mark it delivered from the Order page when the customer collects it. |
  | **Ship to an address** | Address and shipping option as today. | Stock is taken. The Order is *confirmed* and goes to normal fulfilment. |

  Whether a Self-collect Order is handed over at payment is decided when the Order is made and
  stored on it (`hand_over_on_payment`), so a later stock change does not move it. Short stock
  never stops the Order being made, whichever choice.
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
- **The buyer is the email typed in the customisation, never the device's login.** Today a
  Staff-device hold takes `customer_id` from whoever is signed in on the device. A Staff member
  may be a buyer too, but only by typing their own email. A different email typed means the
  Order, its history and its points go to that email's **Customer**. The review step shows the
  email for the customer to check before *Pay* is pressed.
- **Points are used on the customer's own phone, after sign-in (owner, 2026-12-16).** This
  reverses "no points on a customisation or a Staff order" (ADR 0030, ADR 0048) for in-person
  Orders only; ADR 0066 records it. On the pay page (`/pay/[token]`):
  - *Sign in to use your points* shows only when the Order's Customer could spend some (a
    balance at or above the minimum, or a **Migrated customer** who has not claimed yet). A
    customer with nothing to spend sees no prompt.
  - Sign-in is the inline form (Google, or the emailed 6-digit code) and returns to the pay
    page. *Skip and pay* is always there: sign-in never blocks payment.
  - Only the Order's own Customer may spend (`mayUseAccountValue`). Another account is told the
    points belong to a different email and may pay without them.
  - The shop checkout's rules apply unchanged: 100 points = S$1, 500 minimum, at most 50% of
    the products' price after a Discount code, never shipping, at least S$1 paid. Service
    lines are left out of the cap here.
  - Applying points recomputes the Order's discount, tax and total, expires an open Checkout,
    and the Staff device's pop-up shows the new total.
  - Points are reserved when applied and returned if the Order is cancelled or its link
    expires. The 48-hour stale-reservation sweep skips an Order whose Payment link is still
    live; in-person payment takes minutes, so this only matters for a link taken home.
  - **Pay in-store has no points**: there is no page on the customer's phone to sign in on. A
    customer who wants to use points pays by *Pay*.
  - Online customisations (the hold) still take no points.
  - The customer terms ("Points can't be used on custom pillows") are updated, with the 30
    days' notice the terms promise.
- **Earning is unchanged.** A Self-collect Order handed over at payment is delivered when
  paid, so its points start their 30 days at once.
- **The customer's confirmation page** is the pay page's paid state. It shows payment
  confirmed, the order summary without sign-in, and that the invoice was emailed.
- **Invoice (new).** A styled PDF invoice per Order (`@react-pdf/renderer`, already a
  dependency): Mpillow header, invoice number (the order number), date, Customer, lines,
  Discount code, points used, shipping, total, how it was paid. Not a tax invoice while GST
  registration is off. It is attached to the payment receipt email for every Order, viewable
  from the paid pay page, and Staff can *Send invoice* for any paid Order from the Customer
  detail page.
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
- A signed-in customer spends points on the pay page and pays the reduced total; the shop
  checkout would charge the same for that basket. A different account cannot spend them.
- A Staff member signed in on the device who types another email is not the Order's Customer.
- A paid Order's receipt email carries the PDF invoice, and Staff can send it again from the
  Customer page.
- No path settles one customisation twice.
