# 01 — Glossary, ADR 0070, loyalty PRD amendment

**Issue:** not filed
**Type:** AFK
**Status:** built (with the PRD)
**Blocked by:** none
**Labels:** `documentation`, `area:points`

## Goal

The decisions are written down before any code: ADR 0070, the new glossary terms, and the
amended non-goal in the loyalty PRD.

## What was done

- `docs/adr/0070-points-for-care-sleep-visits-and-reviews.md`, and its row in
  `docs/adr/README.md`.
- `CONTEXT.md`, Loyalty points: **Wash day**, **Wash** (cover sheets, pillow case, whole
  pillow), **Tick**, **Moved on**, **Month complete**, **Sleep log**, **Activity points**,
  **Stamp**; the **Points** and **Points ledger** entries name the new kinds. Reviews: **Shop
  review** and **Review request** note ADR 0070.
- `.claude/PRD-loyalty-points/loyalty-points-prd.md`: the non-goal *Points for reviews* points
  to ADR 0070.

## Acceptance criteria

- [x] ADR 0070 states each kind, its amount setting, when it pays and its risk.
- [x] Each new term is in `CONTEXT.md` with an *Avoid* line.
