# 03: Five tabs

Parent: `../results-vs-orders-prd.md`, sections "The two flows" and "Tabs".
Type: AFK. Blocked by: 01, 02. Files: `lib/results/result-stage.ts`,
`lib/results/queue-pairs.ts`, `lib/results/archive.ts`, `lib/results/admin/responses-list.ts`,
`app/[lang]/settings/results/results-client.tsx`, the preview results fixture.

## Build
- `bucketFor` returns `to_do`, `waiting`, `done` or `dropped`. `resultStage` and
  `stuckReason` keep their outputs; only grouping and labels change.
  - `to_do`: `needs_assign`; `awaiting_payment` by **Pay in-store**; stuck by
    `topup_unsettled`, `order_mismatch`, `accept_interrupted`.
  - `waiting`: `awaiting_customer`; `awaiting_payment` by **Pay**; stuck by `hold_rotting`.
  - `done`: `to_build`, `building`, `shipped`, `handed_over`, a `closed` Result that was
    paid, and stuck by `needs_attention` (the Order is paid; the flag is Orders' to show,
    slice 02). The Done row still shows the flag beside the Order link.
  - `dropped`: `measurement_only`; stuck by `abandoned_checkout` or `measurement_residue`; a
    `closed` Result that was not paid.
- A drop reason per Dropped Result, as a pure function: stopped at a step (`draftProgress`),
  left at the card step, saved not bought, declined, hold expired, cancelled, did not pay.
- The list query returns what tells **Pay** from **Pay in-store** on the linked Order (whether
  it has a live Payment link). Read, not written.
- The page shows the five tabs with counts. A Done row's status is the Order's own label
  (`orderStatusLabel`) and number, as a link. The tab names *To build*, *Shipped*, *Stuck*,
  *Unfinished* and *Closed* are deleted, with their labels.
- The preview fixture has at least one row per tab and per drop reason, an in-store Result
  awaiting *Mark as paid*, and a paid in-store **Self-collect** Result.

## Acceptance
- Test: every stage, every stuck reason and each channel (online, Assist link, Staff device)
  lands in exactly one tab; the three unpaid problems land in `to_do`; `needs_attention` lands in
  `done`.
- Test: a pair counts once per tab (`countBuckets`), and archive refusals are unchanged.
- Preview screenshots of each tab, desktop and phone.
