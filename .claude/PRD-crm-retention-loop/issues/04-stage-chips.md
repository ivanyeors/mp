# 04 — Stage chips above the Customers list, counted live

**Issue:** not filed
**Type:** AFK
**Status:** partly built (2026-12-19, slice 13). The chip row is built: *All* and one chip per stage, above the Segments row, under the search box (`app/[lang]/settings/customers/stage-chips.tsx`). Each shows its count from the `admin_customer_lifecycle_counts` summary (the Customer lifecycle chart's source, so a stage's count is what the *Stage* filter lists), "—" when that fails, links to `?stage=<stage>`, and filters the list in place. Still to build: *Email this stage* (a stage chip's menu for `campaigns`, with its Segment saved on first use) and the one-line note under the row
**Blocked by:** 03
**Labels:** `enhancement`, `needs-triage`, `P3`, `area:admin`

## Goal

Staff see the shape of the customer base at a glance. The demo: a row reads *Lead 540 · New 1,280
· Loyal 340 · At risk 85 · Lost 12*; choosing one filters the list.

## What to build

- A chip row beside the Segments row (`segments-row.tsx`), one chip per stage, each a live count
  through `countCustomers` and a link that writes `stage=` into the URL.
- With `campaigns`, a stage chip's menu offers *Email this stage*, as slice 02 does for a Segment.
  The new campaign's Audience is a Segment saved for that stage, created on first use and named
  after it.
- A one-line note under the row: a stage is everyone in it; a campaign still goes only to those
  subscribed to marketing email.

## Acceptance criteria

- [ ] Counts match the list when the chip is chosen.
- [x] A failed count shows a dash, never zero. (slice 13)
- [x] The row scrolls sideways on a phone and never widens the page. (slice 13)
