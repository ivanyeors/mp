# 02 — Unlink a Result linked by mistake

**Issue:** not filed
**Type:** AFK, owner review (moves a paid **Order** and takes back **Points**)
**Status:** built and merged into `claude/ecstatic-cerf-22jd7j`; reviewer said ship (money); awaiting owner review (migration `20261218220000_result_unlink_order.sql` written, not applied)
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
    pair, since that would split the Order, and when a return request, a readjustment booking, a
    Shop review or a review request on the account is tied to it. The Order's phone and shipping
    address stay as they are.
  - **No email before, past *Dropped*** (a card hold, assigned, awaiting payment, accepted, paid):
    refused, since it would be left with no one.
  - **While its Order is being made** (accepted, with or without its Order yet): refused until
    it is captured.
- **Points on a paid Result:** the account loses every Point that Order earned it: its `earn`
  entry, or its pending `points_order_candidates` row before release, and the *pillow named*
  entries for its units, each taken back with a `clawback` entry in `points_ledger`. Points spent
  on the Order stay spent (Points used are never refunded). The earlier person is not given them:
  Points are never transferred.
- The Results, the Order and the Points move in one transaction (`unlink_result`). A lost reply
  is checked by reading the Order again, and Staff are told whether it went through.
- An Audit Log entry `result.customer_unlink`, with the Order moved and the Points taken back; if
  it cannot be written, Staff are told to tell the owner. The link's own entry is what Unlink
  reads: when it cannot be written, the link still stands and Staff are told it can't be unlinked
  from here and to tell the owner.
- The account's marketing consent stays as it is; the confirm says so when the link ticked the
  box. Putting it back is an open owner decision (ADR 0051 (k)).

## Acceptance criteria

- [x] Route test: link then unlink of an unpaid Result leaves the row equal to before, email and
      `data` included; one that had no email is back in *Dropped* with no `customer_id`.
- [x] Route test: unlink of a paid Result moves its Order to the earlier email's Customer, and the
      account's balance drops by exactly the Points that Order earned (released and pending cases).
- [x] Route test: refused for a paid Result that had no email before (the Order keeps it), for an Order with other
      lines, and for a caller without `customers-edit`.
- [x] Unlinking one member of a pair unlinks both.
- [x] Unlink is offered only when the link changed whose Result it is: a Result already the
      account's (by `customer_id` or email) that was linked again to say who it is for gets no
      *Unlink customer…*, from the server or after the link in the Results list.
- [x] Real-SQL assert (`supabase/tests/result-unlink/assert-unlink-order.sql`): a pair in one
      call, a named unit on a pending Order, an unpaid Order that moves, the once-only key, each
      tied-row refusal, the in-flight guard (accepted with no Order, and with its Order reserved
      but not captured) and the changed guards, phone and address kept.
- [x] Race test: an Unlink before the accept's claim, after it, and after its Order is reserved
      but before it is captured never leaves the Order and the Result on different accounts
      (`app/api/results/[id]/accept/__tests__/unlink-race.test.ts`).
- [x] Route and UI tests: a link whose Audit Log entry can't be written still links, and Staff
      are warned it can't be unlinked from here (Results row menu and the Result page panel).
- [ ] `reviewer` subagent on the diff (it moves an Order and Points), its verdict in the pull
      request.
- [x] `preview shoot` of the panel and menu with the Unlink item and the paid confirm
      (fixture `.claude/skills/preview/fixtures/results-unlink.mjs`).
