# 05 — Profile: the account holder sees every linked Result, under its person

**Issue:** not filed
**Type:** AFK, owner review
**Status:** specified, not started
**Blocked by:** 01
**Labels:** `enhancement`, `area:storefront`

## Goal

A signed-in Customer sees, on `/account/results`, every Result linked to their account, grouped
under who it is for (owner decision 3).

## What to build

- Group the Customer's Results by person: theirs first, then each Sleeper by name.
- Each shows its status as the Customer sees it today, and whatever the **Owner** payload already
  carries. Owner review: does the Owner payload show another person's sizing photos to the holder?
  Decide before building; the default is what the payload carries today.
- A Result linked by Staff appears with no step by the Customer: they are its **Owner** by
  `customer_id`.

## Acceptance criteria

- [ ] Test: a Result linked to the account with `sleeperId` shows under that Sleeper's name.
- [ ] Test: a Result unlinked (slice 02) no longer shows.
- [ ] `preview shoot` of `/account/results` for a sample holder with a Sleeper.
