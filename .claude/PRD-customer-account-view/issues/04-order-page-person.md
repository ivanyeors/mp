# 04 — Order page: who each pillow is for, with their photos and measurements

**Issue:** not filed
**Type:** AFK
**Status:** built and merged into `claude/ecstatic-cerf-22jd7j`; reviewer said ship; awaiting owner review
**Blocked by:** none
**Labels:** `enhancement`, `area:admin`

## Goal

On `/settings/orders/[id]`, each pillow or bolster line says who it is for, and a line built from a
Result shows that person's sizing photos and measurements on the line, not only behind *Open result*.

## What to build

- *For <name>* on each unit, from `order_item_sleepers` (no row: the buyer).
- For a line with a `result_id`: the Result's sizing photos as thumbnails (the Result page's
  sizing photos card, reused) and its four measurements.
- *Other orders from this customer*: up to five, linked, with a link to the Customer page.

## Acceptance criteria

- [x] An Order with two units for two people shows each name; an unanswered unit shows the buyer.
- [x] Photos load only for Staff holding `results`.
- [x] `preview shoot` desktop and phone.
