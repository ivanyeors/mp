# 01: Glossary and ADR 0067

Parent: `../results-vs-orders-prd.md` (read it first).
Type: HITL (the owner answers the PRD's open questions). Blocked by: none. Docs only.

## Build
- ADR 0067: a **Result**'s status ends at payment; building, collection, shipping and delivery
  are the **Order**'s and show on Orders only. Results groups by whose turn it is: To do,
  Waiting on customer, Done, Dropped.
- `CONTEXT.md`: add **Dropped Result** (a Result that was not paid: stopped before the card
  step, left at the card step, declined, hold expired, cancelled, or an in-store Order that was
  not paid; kept, never deleted, and reachable by marketing through its email). _Avoid_:
  abandoned cart, lost, closed.
- Amend **Result**, **Draft Result** and **Archived Result** where they name the old tabs
  (*Unfinished*, *Stuck*, *Closed*).
- Record the owner's answers to the three open questions in the ADR.

## Acceptance
- No glossary entry names a Results tab that will no longer exist.
- The owner has read the ADR.
