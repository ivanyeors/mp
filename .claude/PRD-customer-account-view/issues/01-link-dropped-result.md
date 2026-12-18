# 01 — Results menu: *Link customer…* on a Dropped Result, with *Who is this for?*

**Issue:** not filed
**Type:** AFK
**Status:** in progress (branch `claude/ecstatic-cerf-22jd7j`)
**Blocked by:** none
**Labels:** `enhancement`, `area:admin`

## Goal

From the Results list, Staff link a Dropped Result to an existing or new Customer without opening
it, and say who in that account it is for.

## What to build

- On every row in the *Dropped* bucket (archived ones too), the row menu has **Link customer…**
  after **Customer…**, for Staff holding `customers-edit`.
- It opens the Create order popup's customer picker (`OrderCustomerDialog`), titled "Link a
  customer": *Existing customer* search, or *New customer*. The Orders popup is unchanged.
- Picking a Customer opens a confirm step, never a link on one click:
  - *Who is this for?* (PRD open question 1): the account holder, each of the account's people by
    **Name**, or *Someone new* with the Result's name filled in.
  - Mobile (encouraged) when the Customer has none.
  - The marketing email box, ticked, as on the Result page (ADR 0051 e).
- **Link customer** writes, on both members of a **Paired build**: `customer_id`, the Customer's
  email as the Result's (owner decision 1, even over another email), its phone if empty, and
  `data.pillowFor` / `data.sleeperId`. *Someone new* creates the Sleeper now.
- The row shows the new email and marketing note at once, with no reload.
- ADR 0051 gains the 2026-12-18 amendment; CONTEXT.md **Customer** and **Dropped Result** say so.

## Acceptance criteria

- [ ] Route tests: a Dropped guest Draft with its own email links to another Customer and takes
      their email; a Result not in *Dropped* with a differing email is still refused (409); another
      Customer's `sleeperId` is refused; *Someone new* creates one Sleeper and reuses it by name.
- [ ] List tests: no item without `customers-edit` or outside *Dropped*; nothing is written until
      the confirm step; a pair makes two writes; a refusal shows in the dialog and leaves the row.
- [ ] The Orders popup test still reads "New order".
- [ ] `preview shoot` of the Dropped tab menu, the picker and the confirm step, desktop and phone.
- [ ] Stated with file:line: a linked Result, once paid, makes an Order and Points on that account.
