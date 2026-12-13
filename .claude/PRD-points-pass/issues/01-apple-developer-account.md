# 01 — Apple Developer enrolment, the Pass Type ID and its certificate

**Issue:** [#575](https://github.com/ivanyeors/mp/issues/575)
**Type:** HITL (the owner; only the account holder can do this)
**Status:** not started
**Blocked by:** none
**Labels:** `enhancement`, `area:customer-accounts`, `backlog`

## Goal

The company can sign passes. The demo: three secrets are set on the Vercel project and
`pnpm checks points-pass-certificate` (slice 02) reads them and prints the Pass Type ID and the
certificate's expiry date.

## The owner's steps

1. **D-U-N-S number.** Look the company up, or request one, at Apple's D-U-N-S page. The legal
   name and address must match ACRA exactly. Free; allow about a week.
2. **Enrol as an organisation** at developer.apple.com/programs/enroll with an Apple Account on
   a company-domain email, two-factor on. Apple verifies by call or email. US$99 a year,
   charged in local currency. Allow 2 to 5 weeks in all (forum reports; Apple gives no figure).
3. **Pass Type ID.** Certificates, Identifiers & Profiles → Identifiers → add → Pass Type IDs:
   `pass.com.mpillow.points`.
4. **Certificate.** On a Mac, Keychain Access → Certificate Assistant → Request a Certificate
   from a Certificate Authority (saved to disk). In the developer account: Certificates → add →
   Pass Type ID Certificate → choose the ID → upload the request → download the `.cer`. The
   private key stays in that Mac's keychain; export the pair as a `.p12` and keep it somewhere
   safe.
5. **Secrets on Vercel** (Production, marked Sensitive), each the base64 of a PEM file. The
   exact `openssl` commands are written into the runbook by slice 04:
   - `APPLE_PASS_CERT`: the certificate
   - `APPLE_PASS_KEY`: its private key
   - `APPLE_WWDR_CERT`: Apple's Worldwide Developer Relations G4 certificate
   - plus `APPLE_PASS_TYPE_ID` and `APPLE_TEAM_ID` (not secret)
6. **Download the "Add to Apple Wallet" badge** from Apple's guidelines page, accepting the
   artwork licence, and hand over the SVGs.

## Acceptance criteria

- [ ] The membership is in the company's name, not a person's.
- [ ] The private key was never sent by chat or email and is not in the repository.
- [ ] The certificate's expiry date is noted for slice 04.
