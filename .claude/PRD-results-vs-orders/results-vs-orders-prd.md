# PRD: Results end at payment; Orders own everything after

Status: Draft (owner brief 2026-12-16; needs owner review before build)
ADRs: new ADR 0067 (slice 01). Builds on ADR 0002 (hold, assign, Accept), ADR 0050 (**Draft
reminder**), ADR 0051 (a customisation's email finds its **Customer**) and ADR 0066 (a
Staff-device customisation is paid at the counter).
Brief additions (owner, 2026-12-16): keep *Send to Telegram*; remind everyone in *Waiting on
customer* until the hold or link ends; is *Dropped* already a *Lead* Segment (answered under
"Dropped to marketing").
Related: PRD `results-to-customer` (slices 04 to 06, not started: Drafts in the CRM, Staff
follow-up), PRD `results-pair-view` (one row per **Paired build**), PRD
`in-person-customisation-payment` (slices 04 to 06 in progress), PRD `email-marketing`
(**Segment**, **Audience**).
Glossary: **Result**, **Draft Result**, **Archived Result**, **Order**, **Paired build**,
**Source**, **Self-collect**, **Staff assist mode**, **Segment**, **Audience**, **Marketing
consent**, **Draft reminder**. New: **Dropped Result** (slice 01).

## Problem

The Results page has eight tabs: Needs assign, Awaiting customer, To build, Shipped, Stuck,
Unfinished, Closed, Archived. They are the database's stages, not what Staff need to know.

1. **Results repeats Orders.** *To build* and *Shipped* are an **Order**'s status shown a second
   time (`lib/results/result-stage.ts`). Two pages answer "where is this pillow", and they can
   be read differently.
2. **A customer who left has no single place.** They are spread over *Unfinished* (stopped
   mid-way), *Stuck* ("Awaiting card", "Measurement only") and *Closed* (declined, expired,
   cancelled). The red *Stuck* count mixes these with real money problems.
3. **Nothing routes a customer who left to marketing.** The three automatic **Draft reminders**
   reach only a guest's **Draft Result**. The Customers list has no filter for "started a
   customisation and did not buy", so no **Segment** or campaign can be aimed at them.
4. **The in-store flow (ADR 0066) does not fit the tabs.** A Staff-device customisation is never
   assigned or accepted. Once paid it is finished as far as Results is concerned, yet it lands
   in *To build*, *Shipped* or *Closed* depending on the Order.
5. **The row is the old measurement sheet.** Gender, Age group, Shoulder, Measured by and Send
   to Telegram fill the row. Waiting time, days left on the card hold, the amount and the next
   action are not shown.

## Decision (owner, 2026-12-16)

**Results is the customisation up to payment. Orders is everything after payment.**

- A **Result**'s status answers one question: did this customisation get paid, is it still on
  its way to being paid, or did the customer leave.
- Building, collecting, shipping and delivery are the **Order**'s status and show on the Orders
  page only. A paid Result reads *Done* and links to its Order.
- A customisation that was not paid is kept, reads *Dropped*, and can be reached by marketing
  through the email it carries.

## The two flows, and what each page shows

| Step | Results shows | Orders shows |
|---|---|---|
| **Online** (customer alone, card hold) | | |
| Customer stops before the card step | *Dropped* · "Stopped at …" | nothing |
| Customer reaches the card step and leaves | *Dropped* · "Left at the card step" | nothing |
| Card held, build not yet assigned | *To do* · **Assign build** | nothing |
| Assigned, customer has not accepted or paid the balance | *Waiting on customer* · "Hold ends in N days" | nothing |
| Customer declines, or the hold expires, or Staff cancel | *Dropped* · "Declined" / "Hold expired" / "Cancelled" | nothing |
| Customer accepts, card charged | *Done* · link to the Order | the Order, *Confirmed*, then its own statuses |
| **Assist link** (Staff send a link, no hold) | as online from "build not yet assigned" | as online |
| **In store** (Staff device, ADR 0066) | | |
| Measured or customised, *Save without purchasing* or left | *Dropped* · "Stopped at …" / "Saved, not bought" | nothing |
| **Pay** pressed, customer has not paid the link yet | *Waiting on customer* · "Payment link sent" | the Order, unpaid |
| **Pay in-store** pressed, Staff have not marked it paid | *To do* · **Open order** (to *Mark as paid*) | the Order, unpaid, with *Mark as paid* |
| Paid (link, or *Mark as paid*) | *Done* · link to the Order | the Order: *Delivered* at once for a **Self-collect** build made from stock, otherwise *Confirmed* and on to fulfilment |
| Unpaid Order cancelled or its link expired | *Dropped* · "Did not pay" (the Result is payable again) | the Order, *Cancelled* |

Unchanged: the hold, assignment, Accept and capture online (ADR 0002); **Pay** and **Pay
in-store** (ADR 0066); every money path. This PRD changes how Results are grouped, shown and
handed to marketing. It moves no money and changes no Result or Order status.

## Design

### Tabs

Five tabs, in this order. Only *To do* can show a red count.

| Tab | Holds | Replaces |
|---|---|---|
| **To do** | What waits on Staff: builds to assign, in-store Orders to mark paid, and a Result whose payment did not complete (top-up paid but not settled, linked to an Order without capture, Accept interrupted), each named on the row | *Needs assign*, the real part of *Stuck* |
| **Waiting on customer** | What waits on the customer: Accept or a Balance payment, an unpaid Payment link. A hold with 1 day left is flagged red on the row | *Awaiting customer*, "Hold expiring" from *Stuck* |
| **Done** | Paid. One line with the Order number and the Order's own status as a link, read from the Order, never a second status kept by Results | *To build*, *Shipped*, the paid part of *Closed* |
| **Dropped** | Not paid: every row in the table above marked *Dropped*, each with its reason | *Unfinished*, "Awaiting card" and "Measurement only" from *Stuck*, the unpaid part of *Closed* |
| **Archived** | Unchanged (**Archived Result**) | *Archived* |

- A **Paired build** stays one row and counts once per tab, as today (`groupPairs`).
- A *Dropped* Result that moves again (the customer continues, Staff press **Pay**) leaves
  *Dropped* by itself, as an archived one does today.
- The stage engine (`resultStage`) keeps computing what it does. Only the grouping
  (`bucketFor`) and the labels change, so every existing rule about holds, archive refusals and
  SLA alerts keeps its input.

### Row

One row answers who, what, where it came from, how long, how much, and what to press.

| Column | Content |
|---|---|
| Customer | Name, email under it (as today) |
| Build | Product badges and build spec (as today, one row per pair) |
| Channel | *Online*, *Assist link* or *In store*, with the **Location** for *In store* |
| Status | The reason or wait: "Hold ends in 2 days", "Stopped at Fillings", "Order #1042 · Shipped" |
| Amount | The held, quoted or paid amount |
| Action | One button for the tab: **Assign build**, **Open order**, **Request payment**, **Send continue link** |

Gender, Age group, Shoulder and ID move to the Result page.

***Send to Telegram* is kept (owner, 2026-12-16).** It does what it does today: posts the
Result to the team's group once and marks it sent (`is_final`). It stays one press from the
list:

- On a *To do* row it is a second button beside the row's action, reading *Send to Telegram*
  until sent and *Sent to group* after.
- On every other tab it is in the row menu. The bulk bar keeps it, with *Set location*, *Export
  CSV* and *Archive*.
- It needs *Measured by*, as today. With the Measured by column gone from the row, a send with
  nobody chosen asks "Who measured?" in a small dialog, saves the answer and sends, in place
  of today's error message. Measured by can also be set on the Result page.

The phone list shows Customer, Build, Status and the action; *Send to Telegram* is in its row
menu.

### Reminders while waiting on the customer

Owner, 2026-12-16: every Result in *Waiting on customer* is reminded by email, by itself, until
its hold or link ends.

What exists today (`lib/payment-reminders`, run by the `results-sla` job):

| Waiting for | Reminded today? |
|---|---|
| Accept or a Balance payment on an assigned build | Yes: the *Payment reminder* (`results.balance_due`), 3 days after assignment, then every 3 days, at most 3, never after the hold ends. The numbers are settings. Sent whatever the Marketing consent, since it is about their own purchase. |
| The same, assigned late in the hold | **No.** The first reminder is due 3 days after assignment. A build assigned on day 5 of a 7-day hold has its first reminder due after the hold ends, so none is sent. |
| An unpaid Payment link (in-store **Pay**) | **No.** One **Payment request** email when the link is made, then nothing for its 7 days. |
| A Result with no email | No, and cannot be. |
| The Mbolster of a **Paired build** | Covered by the Mpillow's reminder, which carries both amounts. Unchanged. |

What this PRD adds:

- **A last-day reminder.** One reminder 24 hours before the hold or link ends, unless one was
  sent in the 24 hours before. It is sent even when the usual count is used up or the usual
  schedule never came due, so nobody in *Waiting on customer* reaches the end unreminded.
- **Payment links are reminded too.** An unpaid Payment link gets the same schedule, measured
  from when the link was made and ending when it expires, with its own email (*Payment link
  reminder*, editable under Email templates, carrying the same **Pay** button). This covers
  every unpaid Payment link, a **Staff order**'s included.
- **It stops by itself** when the customer pays, accepts or declines, when Staff cancel, and
  when the hold or link ends. A **Pay in-store** Order has no link and is waiting on Staff, so
  it gets none.
- **The row shows it:** "Reminder 1 of 3 sent · next in 2 days", "Last-day reminder sent", or
  "No email: cannot be reminded".

These emails stay transactional: no Unsubscribe link and no consent check, as the Payment
reminder is today.

### Queue behaviour

- Opens on *To do*; if it is empty, on *Waiting on customer*.
- The tab, search and filters live in the URL, so Back, refresh and a link from Telegram or the
  sidebar land on the same view.
- *To do* and *Waiting on customer* sort longest-waiting first. *Done* and *Dropped* sort
  newest first.
- The sidebar badge equals the *To do* count.

### Orders takes what Results gives up

Before *To build* and *Shipped* leave Results, the Orders page must answer the same questions:

- **"Order needs attention" moves to Orders (owner, 2026-12-17).** A paid Result is *Done*
  whatever happens to its Order afterwards; only a Result with no completed payment stays in
  *To do*. The Orders page shows the flag on the row and has a *Needs attention* filter, and
  the **Orders entry in the sidebar carries a count** of paid Orders needing attention, red, as
  Results' does. Today the Orders list shows the flag nowhere and the sidebar entry has no
  count, so both are new.
- A filter *Custom builds* (Orders that carry a `result_id`), usable with the status filter, so
  "custom pillows to build" is Orders filtered to *Custom builds* + *Confirmed*.
- A custom Order's row shows its build spec, and its page links back to the Result.
- Slice 02 first lists what the two Results tabs show today and confirms each item has a place
  on Orders. If Orders already has one, that part is not rebuilt.

### Dropped to marketing

All of this reuses the email marketing already built. No new send path.

- **Is a Dropped customer already a *Lead*? Mostly, but *Lead* is not a list of them.** Every
  email given in a customisation finds or makes its **Customer** (ADR 0051, built), and a
  Customer with no purchase or attended booking reads *Lead*. The Customers list can already be
  filtered by stage and saved as a **Segment**. Four things stop *Lead* standing in for
  *Dropped*:
  - *Lead* also holds people who only signed up, joined the newsletter or were imported and
    never bought. Nothing on the Customer says which Leads started a customisation: the *Lead*
    sub-statuses (*Started*, *Quoted*, *Quote lost*) are `results-to-customer` slice 04, not
    built.
  - A past buyer who drops a second customisation stays *New* or *Loyal*.
  - Someone who unsubscribed and never bought reads *Lost*.
  - A Result with no email has no Customer at all.

  So the filter below is still needed. It and the *Lead* sub-statuses read one shared rule.
- **A Customers-list filter, *Customisation*:** *Dropped* (with the reason: stopped before the
  card step, left at the card step, declined or expired, did not pay in store) and how long
  ago. It lists a **Customer** who has a Dropped Result and no paid **Order** since. Saved as a
  **Segment**, it is an **Audience** for a campaign. **Marketing consent**, suppression and the
  Rest period narrow it at every send, as for any Audience.
- **The *Dropped* tab links to it:** *Email these customers* opens the Customers list with the
  filter set. A Dropped row shows what marketing can do with it: "Reminder 2 of 3 sent", "No
  consent", or "No email" (a Staff-measured Result with no email cannot be reached; ADR 0066
  and `results-to-customer` slice 06 close that gap at the source).
- **Automatic Draft reminders are unchanged** (ADR 0050): a guest's Draft only. Reaching the
  other Dropped reasons is a campaign Staff choose to send, not a new automatic email. An
  automatic reminder for "left at the card step" is listed under Later.
- One Staff member following up one person (*Send continue link*, *Copy link*, a follow-up) is
  `results-to-customer` slice 05 and is not repeated here; the row's action button uses it once
  built.

## Non-goals

- Any change to holds, assignment, Accept, capture, **Pay**, **Pay in-store** or *Mark as paid*.
- New Order statuses, or a redesign of the Orders page beyond the filter, build spec and link.
- New automatic emails.
- Deleting Dropped Results. They are kept; Archive stays the way to file one.

## Risks

| Risk | Mitigation |
|---|---|
| A money problem is hidden by the regrouping. | Slice 03 has a test per stage and per stuck reason proving each lands in exactly one tab, and that the three unpaid problems land in *To do* and a paid Result with a flagged Order lands in *Done*. |
| The build team loses its *To build* list. | Slice 02 (Orders) ships before slice 03 removes the tabs. |
| A campaign reaches someone who has since bought. | The filter excludes a Customer with a paid Order after the Dropped Result; the Audience is read again when each Wave is planned. |
| A campaign reaches someone who never agreed. | Only `subscribed` Customers receive a campaign; the filter does not change that rule and has a test for it. |
| A reminder reaches someone who has just paid, or arrives twice. | The planner is a pure function tested for paid, accepted, cancelled and expired; the sent counter is written before the next run can read it, as the Payment reminder's is today. |
| *Dropped* fills with thousands of old Drafts. | Newest first, the reason filter, and Archive in bulk, as today. |

## Success criteria

- Results has no tab or status named after building, shipping or delivery. A paid Result reads
  *Done* and its Order status is the Orders page's, word for word.
- Every Result is in exactly one of To do, Waiting on customer, Done, Dropped (a Paired build in
  at most one per build), or Archived.
- A Staff-device customisation that is paid shows *Done* on Results with no step in between,
  and its Order shows on Orders.
- The red count on Results counts only rows Staff must act on.
- From *Dropped*, Staff reach a Customers list of the same people in one press, save it as a
  Segment and can choose it as a campaign Audience.
- The build team finds custom pillows to build on Orders.
- *Send to Telegram* works from the list on every tab, with one press on a *To do* row.
- No Result with an email leaves *Waiting on customer* by its hold or link ending without at
  least one reminder having been sent.

## Owner decisions (2026-12-17)

1. **Declined, hold expired and cancelled read as *Dropped*,** each with its reason, and the
   reason can be chosen in the Customers filter.
2. **A campaign may reach a Customer whose Dropped Result Staff measured,** when they have
   Marketing consent (expected to be rare). Automatic Draft reminders still never go to them
   (ADR 0050).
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
