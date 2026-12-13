# 03 — The balance on the pass follows the ledger

**Issue:** [#577](https://github.com/ivanyeors/mp/issues/577)
**Type:** AFK
**Status:** not started
**Blocked by:** 02
**Labels:** `enhancement`, `area:customer-accounts`, `backlog`

## Goal

When a Customer's balance changes, the pass on their phone changes and the lock screen says
"You now have 1,300 points". The demo, after slice 05's promote: Staff add 100 points on the
customer's page and the owner's iPhone shows the new balance within a minute.

## What to build

- **Migration:**
  - `points_pass_registrations` (pass, device library identifier, push token; unique per pass
    and device); server-only.
  - An after-insert trigger on `points_ledger` that stamps `changed_at` on the Customer's pass,
    if they have one. It changes nothing else and must not be able to fail the insert's
    transaction for a Customer without a pass.
- **The pass gains** `webServiceURL` (mpillow.com, from `NEXT_PUBLIC_SITE_URL`) and
  `authenticationToken`: an HMAC of the serial number under `POINTS_PASS_TOKEN_SECRET`,
  compared in constant time.
- **Five routes** under `app/api/wallet/v1/`, to Apple's specification
  (developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes):
  - `POST devices/{device}/registrations/{passType}/{serial}`: 201, or 200 if already there
  - `DELETE` the same path: 200
  - `GET devices/{device}/registrations/{passType}?passesUpdatedSince=`: 200 with the serials
    and a new tag, or 204
  - `GET passes/{passType}/{serial}`: the freshly built pass with `Last-Modified`; 304 when
    unchanged
  - `POST log`: 200; the lines go to the server log
  Every route validates its path and body, answers 401 on a wrong token, and is rate-limited
  like the other public endpoints.
- **The sender** `sendPointsPassUpdates(customerIds?)`: for each pass whose balance differs
  from `pushed_balance`, push to each registration over `node:http2` with the certificate,
  topic `APPLE_PASS_TYPE_ID`, body `{}`; then store the balance as `pushed_balance`. A 410 or
  BadDeviceToken deletes the registration. A failure leaves `pushed_balance` alone, so the
  daily job tries again.
- **Where it is called,** after the response, never blocking it:
  - the Stripe webhook (an order paid with points; a refund's clawback) and the outside-refund
    path;
  - the Staff adjustment route;
  - sign-in (the Claim bonus) and the Explore action that grants the Welcome bonus;
  - `results-sla`, after the points runners, for every pass (earned points, milestones, flower
    points and retries).
  Not at checkout creation or release: an abandoned checkout sends nothing.

## Checks left behind

- Tests for each route's status codes, including a wrong token, an unknown serial and a
  repeated registration.
- A database test: an insert into `points_ledger` for a Customer with a pass moves
  `changed_at`; for one without, it succeeds and changes nothing.
- A sender test with a fake APNs: no push when the balance equals `pushed_balance` (reserve
  then release); one push per registration when it differs; a 410 removes the registration; a
  failed push is retried on the next run.

## Acceptance criteria

- [ ] No existing points function is edited.
- [ ] A balance that changes and changes back sends nothing.
- [ ] One real push is sent from a production build to the owner's phone before the slice is
      called done (with slice 05).
- [ ] The pull request says it touches money and records the `reviewer` verdict.
