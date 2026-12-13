# 07 — Add to Google Wallet

**Issue:** [#581](https://github.com/ivanyeors/mp/issues/581)
**Type:** AFK, then HITL (the owner's Android test)
**Status:** not started
**Blocked by:** 03, 05; 06 to go public
**Labels:** `enhancement`, `area:customer-accounts`, `backlog`

## Goal

An Android Customer adds the same pass to Google Wallet, and its balance follows the ledger.
The demo: on an Android phone the Profile shows Google's button; the pass shows name and
balance; a Staff adjustment changes it.

## What to build

- **One loyalty class** (the template: logo, colours, programme name "Mpillow points"), created
  once by a script, and **one loyalty object per Customer** (first name, balance, the same
  links as the Apple pass). No barcode.
- **The button:** Google's own artwork, a link to `https://pay.google.com/gp/v/save/<jwt>`. The
  JWT is signed on the server with the service account and references the object by id, which
  is created first through the REST API so the link stays short.
- **A column on `points_passes`** recording that the Customer has a Google object.
- **Updates:** `sendPointsPassUpdates` also sends one `PATCH` of the balance to Google for such
  a Customer. Same rule: only when the balance differs from the last one sent.
- **Which button shows:** Android sees Google's, Apple devices see Apple's, anything else sees
  both lines of guidance. Its own setting, `points_pass_google_enabled`, off until the owner's
  test and publishing access.
- Google has no lock-screen message for a developer's update; the pass simply shows the new
  balance. Do not build around that.

## Checks left behind

- A test that the JWT verifies with the service account's public key and carries no balance or
  name in the link.
- A sender test with a fake Google API: no call when the balance is unchanged; a failed call
  is retried by the daily job.

## Acceptance criteria

- [ ] The owner's Android test: add, see the balance, see it change after a Staff adjustment.
- [ ] Google's brand guidelines for the button are followed.
- [ ] The pull request says it touches money and records the `reviewer` verdict.
