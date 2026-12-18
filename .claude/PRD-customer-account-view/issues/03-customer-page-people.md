# 03 — Customer page: each person's Results with their own status, and the account's Orders

**Issue:** not filed
**Type:** AFK
**Status:** built and merged into `claude/ecstatic-cerf-22jd7j`; reviewer said ship; awaiting owner review
**Blocked by:** 01
**Labels:** `enhancement`, `area:admin`

## Goal

On `/settings/customers/[id]`, Staff see the whole account by person: the holder first, then each
Sleeper, with that person's Results, pillows, fittings and photos, and the account's Orders in one
list (owner decisions 4 and 5).

## What to build

- Under each person (the Pillow card per person from `PRD-sleepers` slice 03): their Results of
  every status, each with its queue status (To do, Waiting on customer, Done, Dropped, Archived) as
  Results shows it, its build, its sizing photos as thumbnails, and its actions (Open, Request
  payment, Archive, Unlink, change who it is for). A status changes through those actions, as on
  Results; there is no free status edit.
- An Orders list for the account, newest first: number, date, status, total, and each pillow line's
  *For <name>*.
- Read under `customers` plus `results`; photos only for Staff, never on the Profile unless slice 05
  says so.

## Acceptance criteria

- [x] A sample Customer with a holder Result, a Sleeper with a Dropped Result and two Orders shows
      each Result under its person with the status Results gives it (test against `queue-row`).
- [x] Without `results`, the Results and photos are left out and the rest still shows.
- [x] `preview shoot` desktop and phone; a Customer with no Sleepers looks as today.
