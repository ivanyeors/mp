# Points pass: vertical slices (issues)

A breakdown of the PRD (`../points-pass-prd.md`). Each slice is a thin, demoable path.

- **Tracker:** not filed yet.
- **Status:** backlog. Plan only (owner, 2026-12-13).
- **Labels:** `enhancement`, `area:customer-accounts`, `backlog`.

## Slices

| # | Title | Type | Status | Blocked by |
|---|-------|------|--------|------------|
| [01](01-apple-developer-account.md) | Apple Developer enrolment, the Pass Type ID and its certificate | HITL | not started | none |
| [02](02-points-pass.md) | The Points pass: a signed pass a Customer adds from the Profile | AFK | not started | none to build; 01 to try on a phone |
| [03](03-live-balance.md) | The balance on the pass follows the ledger | AFK | not started | 02 |
| [04](04-certificate-expiry.md) | Certificate expiry warning and the renewal runbook | AFK | not started | 02 |
| [05](05-iphone-test-and-switch-on.md) | The owner's iPhone test, then switch on | HITL | not started | 01, 03, 04 |
| [06](06-google-issuer-account.md) | Google Wallet issuer account and publishing access | HITL | not started | none |
| [07](07-google-wallet.md) | Add to Google Wallet | AFK | not started | 03, 05; 06 to go public |

## Build order

1. **01 starts now.** It is the owner's and takes weeks; nothing else waits on it to be built.
2. **02,** then **03 and 04 in parallel** (03 is the web service and the push; 04 is one check
   in the daily job and a runbook).
3. **05** once 01 is done and 02 to 04 are promoted.
4. **06** can start alongside 01. **07** after 05.

## Hazards

The PRD lists five. The two that decide a deploy: updates cannot be tested on stage (the web
service must be on mpillow.com, behind `points_pass_enabled`), and every pull request here needs
the owner's review (migration, ledger trigger, new dependency).
