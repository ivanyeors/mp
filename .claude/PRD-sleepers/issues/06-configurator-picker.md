# 06 — Configurator: Pillow for picks a Sleeper

**Issue:** not filed
**Type:** AFK, then HITL (the owner confirms who is asked)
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

## Owner decision to confirm

**Who is asked.** Today only a signed-in Customer who already has a pillow (owner, 2026-11-19).
This slice asks every signed-in Customer, so a first order for a family is tied from the start.
The alternative is to leave it, since slice 04 asks everyone after they buy. Build the alternative
if the owner has not confirmed.

## Acceptance criteria

- [ ] Route test: a `sleeperId` of another Customer is refused.
- [ ] Test: a paid Result *for someone else* named "Mum", on an account that has "mum", ties to
      the existing Sleeper and creates none.
- [ ] Test: a Result with no answer writes no row.
- [ ] `preview shoot` of the first question with two Sleepers on the account, desktop and phone.

## HITL

- [ ] The owner confirms who is asked.
