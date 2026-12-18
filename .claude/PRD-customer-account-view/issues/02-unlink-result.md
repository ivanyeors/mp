# 02 — Unlink a Result linked by mistake

**Issue:** not filed
**Type:** AFK, owner review (moves a paid **Order** and takes back **Points**)
**Status:** built on branch `prd/customer-account-view/02-unlink-result`, awaiting review (migration `20261218203000_result_unlink_order.sql` written, not applied)
**Blocked by:** 01
**Labels:** `enhancement`, `area:admin`

## Goal

Staff undo a wrong link (owner decision 3), and the Result is as it was before it. When the Result
is already paid, its Order leaves the account too and the account loses the Points that Order
earned it (owner, 2026-12-18: "unlinked results that has a paid/completed order should also remove
the points as well").

## What to build

- **Unlink customer** on the Result page's Customer panel and in the Results row menu, for
  `customers-edit`, with a confirm naming the Customer, and, when the Result is paid, saying its
  Order moves and how many Points come off the account.
- It puts back what the link changed: `customer_id`, the Result's email and phone as they were
  before (the link records them in its Audit Log entry), and its *Who is this for?* answer, on
  both members of a pair, and drops the link's `data.linkedEmail` and `data.linkedPhone` marks
  (ADR 0051 amendment, slice 01b). A Sleeper the link created stays on the account; it can be removed there
  when nothing else is tied to it (ADR 0065).
- Where it goes (owner, 2026-12-18, PRD answer 6):
  - **The Result had an email before the link:** back to that email's **Customer**, made if
    needed (ADR 0051).
  - **It had none:** back to *Dropped*, linked to no one.
  - **A Result and its Order stay together.** A paid Result's **Order** moves with it to the
    earlier email's Customer. A paid Result that had no email before cannot be unlinked: an Order
    always keeps an email. Also refused when the Order holds anything besides this Result and its
    pair, since that would split the Order.
- **Points on a paid Result:** the account loses every Point that Order earned it: its `earn`
  entry, or its pending `points_order_candidates` row before release, and the *pillow named*
  entries for its units, each taken back with a `clawback` entry in `points_ledger`. Points spent
  on the Order stay spent (Points used are never refunded). The earlier person is not given them:
  Points are never transferred.
- An Audit Log entry `result.customer_unlink`, with the Order moved and the Points taken back.

## Acceptance criteria

- [x] Route test: link then unlink of an unpaid Result leaves the row equal to before, email and
      `data` included; one that had no email is back in *Dropped* with no `customer_id`.
- [x] Route test: unlink of a paid Result moves its Order to the earlier email's Customer, and the
      account's balance drops by exactly the Points that Order earned (released and pending cases).
- [x] Route test: refused for a paid Result that had no email before (the Order keeps it), for an Order with other
      lines, and for a caller without `customers-edit`.
- [x] Unlinking one member of a pair unlinks both.
- [ ] `reviewer` subagent on the diff (it moves an Order and Points), its verdict in the pull
      request.
- [x] `preview shoot` of the panel and menu with the Unlink item and the paid confirm
      (fixture `.claude/skills/preview/fixtures/results-unlink.mjs`).
