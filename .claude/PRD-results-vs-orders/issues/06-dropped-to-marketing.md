# 06: Dropped to marketing

Parent: `../results-vs-orders-prd.md`, section "Dropped to marketing".
Type: AFK. Blocked by: 03. Touches `supabase/` (the Customers overview or its filter): owner
review. Read CONTEXT.md **Segment**, **Audience**, **Marketing consent**, **Draft reminder**.

## What is already true (audit, 2026-12-16)
- A Dropped Result with an email already has a **Customer** (ADR 0051), who reads *Lead* when
  they have never bought. Stage *Lead* is a Customers-list filter and can be saved as a
  **Segment** today. No ready-made *Lead* Segment was found in the code.
- *Lead* is wider and narrower than *Dropped*: it includes sign-ups, newsletter joins and
  imported non-buyers; it misses a past buyer who drops again (*New*, *Loyal*), someone
  unsubscribed (*Lost*) and a Result with no email (no Customer). Nothing on the Customer says
  a Lead started a customisation.
- Not checked: production. A Dropped Result saved before ADR 0051 may have an email and no
  `customer_id`.

## Build
- Count Dropped Results that have an email and no `customer_id`. If there are any, link them
  with the function ADR 0051 uses (`lib/crm/customisation-customer.ts`), as a script the owner
  runs, with a dry run that prints the count first. It records no **Marketing consent**.
- The drop rule is shared with the *Lead* sub-statuses of `results-to-customer` slice 04
  (*Started*, *Quoted*, *Quote lost*), so whichever is built second reuses it.
- Customers-list filter *Customisation: Dropped* in `lib/crm/customer-filters.ts` and the SQL
  behind it, with an optional reason and "within / over N days". It matches a **Customer** with
  a **Dropped Result** (by `customer_id`, as ADR 0051 links them) and no paid **Order** after
  it. The drop rule is the one from slice 03, in one place the SQL and TypeScript are tested
  against each other.
- The filter is part of the filter state a **Segment** saves, so it works as an **Audience**
  with no change to sending.
- Results, *Dropped* tab: *Email these customers* opens the Customers list with the filter
  set. Each Dropped row shows one of: "Reminder N of 3 sent" (ADR 0050), "No consent", "No
  email", or nothing.
- No new email and no change to who receives a **Draft reminder**.

## Acceptance
- Test: a Customer who paid after dropping is not matched; one who dropped twice is matched
  once.
- Test: an unsubscribed Customer is listed by the filter and is not a recipient of an Audience
  built on it.
- Test: the tab's link and the filter return the same Customers on the fixture.
- Preview screenshots: the Dropped tab, the Customers list with the filter, the Segment in a
  campaign's Audience picker.
