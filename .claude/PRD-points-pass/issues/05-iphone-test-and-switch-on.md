# 05 — The owner's iPhone test, then switch on

**Issue:** [#579](https://github.com/ivanyeors/mp/issues/579)
**Type:** HITL
**Status:** not started
**Blocked by:** 01, 03, 04
**Labels:** `enhancement`, `area:customer-accounts`, `backlog`

## Goal

The pass is proven on a real phone before any customer sees the button.

## Why it is its own slice

Apple's phones reach the web service only on mpillow.com, and pass pushes are delivered only in
production. So slices 02 to 04 are promoted with `points_pass_enabled` off, and the test is
done there on the owner's own account: while the setting is off, the download link works only
for a Customer whose email is an Owner's Staff login (slice 02).

## The owner's test

1. Open `/api/account/points-pass` on an iPhone signed in as a Customer with points. The Add sheet shows the
   Mpillow pass; add it.
2. Check the front and back against the approved design: name, balance, worth, links, contact
   details, no date, none of the banned words.
3. Staff add 100 points on that customer's page. Within a minute the pass shows the new balance
   and the lock screen says "You now have … points".
4. Start a checkout that uses points and abandon it. Nothing arrives.
5. Remove the pass from Wallet. The registration row is gone.
6. Repeat step 1 in Chrome on iPhone, and open the Profile on a Mac and on an Android phone to
   read what each shows.

## Then

- Turn on `points_pass_enabled`.
- Record the certificate's expiry date in the runbook.

## Acceptance criteria

- [ ] Every step above passed, with a screenshot of the pass front, back and the lock-screen
      message.
- [ ] Anything that failed went back to its slice before the switch was turned on.
