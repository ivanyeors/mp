# 06 — Configurator: Pillow for picks a Sleeper

**Issue:** not filed
**Type:** AFK
**Status:** specified, not started
**Blocked by:** 02
**Labels:** `enhancement`, `area:configurator`

## Goal

A Customer buying for someone they have bought for before picks that person instead of typing
the name again, and the pillow arrives on the account already tied to them.

## What to build

- The **Pillow for** question offers *For me*, each Sleeper on the account, and *For someone
  else* (name). Picking a Sleeper fills the name and, where a Fitting record or an earlier Result
  is theirs, offers its answers.
- The Result keeps `data.pillowFor` as now and gains `data.sleeperId` when a Sleeper was picked.
  The API route checks the Sleeper is the caller's.
- When the Result's Order is paid, the unit's `order_item_sleepers` row is written from the
  answer (creating the Sleeper for a new name), `answered_by = 'result'`. It earns no points: the
  Customer's Save in their account does (slice 05).
- A guest, a Staff device and an **Assist link** are still not asked.

## Owner decision (2026-12-15)

**Every signed-in Customer is asked**, whether or not they already have a pillow: "the first
pillow a customer buys might not be for themselves". This replaces the 2026-11-19 rule (only a
Customer who already has a pillow). `loadSignedInPillowOwner` no longer gates the question.

## Acceptance criteria

- [ ] Route test: a `sleeperId` of another Customer is refused.
- [ ] Test: a paid Result *for someone else* named "Mum", on an account that has "mum", ties to
      the existing Sleeper and creates none.
- [ ] Test: a Result with no answer writes no row.
- [ ] Test: a signed-in Customer with no pillow is asked; a guest is not.
- [ ] `preview shoot` of the first question with two Sleepers on the account, desktop and phone.
