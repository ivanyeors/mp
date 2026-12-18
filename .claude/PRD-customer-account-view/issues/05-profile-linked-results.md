# 05 — Profile: the account holder sees every linked Result, under its person

**Issue:** not filed
**Type:** AFK
**Status:** built and merged into `claude/ecstatic-cerf-22jd7j`; reviewer said ship; awaiting owner review
**Blocked by:** 01
**Labels:** `enhancement`, `area:storefront`

## Goal

A signed-in Customer sees, on `/account/results`, every Result linked to their account, grouped
under who it is for (owner decision 3).

## What to build

- Group the Customer's Results by person: theirs first, then each Sleeper by name.
- Each shows its status as the Customer sees it today and its sizing photos, also for another
  person's Result, as long as it is linked to the account (owner, 2026-12-18). An unlinked Result
  shows nothing of it.
- A Result linked by Staff appears with no step by the Customer: they are its **Owner** by
  `customer_id`.

## Acceptance criteria

- [x] Test: a Result linked to the account with `sleeperId` shows under that Sleeper's name.
- [x] Test: a linked Sleeper's Result shows its photos; once unlinked (slice 02) it and its photos
      no longer show.
- [x] `preview shoot` of `/account/results` for a sample holder with a Sleeper.
