# 06 — Google Wallet issuer account and publishing access

**Issue:** [#580](https://github.com/ivanyeors/mp/issues/580)
**Type:** HITL (the owner)
**Status:** not started
**Blocked by:** none
**Labels:** `enhancement`, `area:customer-accounts`, `backlog`

## Goal

The company can issue Google Wallet passes to anyone, not only test accounts.

## The owner's steps

1. Create an Issuer account in the Google Pay & Wallet Console with the company's Google
   account, and fill in the Business Profile.
2. In the company's Google Cloud project, enable the Google Wallet API and create a service
   account; add it as a user on the issuer account. Put its key in Vercel as a secret
   (`GOOGLE_WALLET_SERVICE_ACCOUNT`) and the issuer id as `GOOGLE_WALLET_ISSUER_ID`.
3. Until Google approves, the account is in demo mode: passes reach only listed test accounts
   and are marked "[TEST ONLY]". Add the owner's Google account as a tester.
4. When slice 07 is built, click **Request publishing access**. Google reviews the account and
   publishes no timeline.

## Acceptance criteria

- [ ] The issuer id and the service account key are set on Vercel, and the key is nowhere else.
- [ ] Publishing access is granted before slice 07 is switched on for customers.

## Unconfirmed

Google's pages show no fee for the Wallet API; no statement from Google confirming it is free
was found.
