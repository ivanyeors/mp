# 04 — Certificate expiry warning and the renewal runbook

**Issue:** [#578](https://github.com/ivanyeors/mp/issues/578)
**Type:** AFK
**Status:** not started
**Blocked by:** 02
**Labels:** `enhancement`, `area:customer-accounts`, `backlog`

## Goal

The certificate never lapses unnoticed. The demo: with a certificate 20 days from expiry, the
daily job's report says "The Apple Wallet certificate expires on 3 Jan 2028. Renew it:
docs/points-pass-certificate.md".

## What to build

- **In `results-sla`:** read the certificate's expiry; from 30 days before, say so every day
  through the channel the job already reports problems on. Say it too if the secrets are
  missing while `points_pass_enabled` is on.
- **On Settings → Discounts → Points:** the `points_pass_enabled` switch, with the
  certificate's expiry date beside it. The switch refuses to turn on without a valid
  certificate.
- **`docs/points-pass-certificate.md`:** the first-time steps from slice 01 with the exact
  `openssl` commands, and renewal: make a new certificate for the same Pass Type ID, replace
  the two secrets, redeploy, never revoke the old one. Also: the membership must be renewed
  each year, and `POINTS_PASS_TOKEN_SECRET` is never changed.

## Checks left behind

- A test of the expiry rule at 31, 30 and 0 days and after expiry.
- A test that the switch refuses without a certificate.

## Acceptance criteria

- [ ] The warning names the date and the runbook.
- [ ] Preview of the settings page, desktop and phone.
