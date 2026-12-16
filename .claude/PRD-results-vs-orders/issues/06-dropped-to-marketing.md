# 06: Dropped to marketing

Parent: `../results-vs-orders-prd.md`, section "Dropped to marketing".
Type: AFK. Blocked by: 03. Touches `supabase/` (the Customers overview or its filter): owner
review. Read CONTEXT.md **Segment**, **Audience**, **Marketing consent**, **Draft reminder**.

## Build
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
