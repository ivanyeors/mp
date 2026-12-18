# 02 — Unlink a Result linked by mistake

**Issue:** not filed
**Type:** AFK
**Status:** specified, not started
**Blocked by:** 01
**Labels:** `enhancement`, `area:admin`

## Goal

Staff undo a wrong link (owner decision 3), and the Result is as it was before it.

## What to build

- **Unlink customer** on the Result page's Customer panel and in the Results row menu, for
  `customers-edit`, with a confirm naming the Customer.
- It puts back what the link changed: `customer_id`, the Result's email and phone as they were
  before (the link records them in its Audit Log entry), and its *Who is this for?* answer, on
  both members of a pair. A Sleeper the link created stays on the account; it can be removed there
  when nothing else is tied to it (ADR 0065).
- Refused once the Result is on an **Order** (PRD open question 2), with the reason in the menu.
- An Audit Log entry `result.customer_unlink`.

## Acceptance criteria

- [ ] Route test: link then unlink leaves the row equal to before, email and `data` included.
- [ ] Route test: a Result on an Order is refused; a caller without `customers-edit` is refused.
- [ ] Unlinking one member of a pair unlinks both.
- [ ] `preview shoot` of the panel and menu with the Unlink item.
