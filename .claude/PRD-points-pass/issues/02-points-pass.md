# 02 — The Points pass: a signed pass a Customer adds from the Profile

**Issue:** [#576](https://github.com/ivanyeors/mp/issues/576)
**Type:** AFK
**Status:** not started
**Blocked by:** none to build and check; 01 to try on a phone
**Labels:** `enhancement`, `area:customer-accounts`, `backlog`

## Goal

A signed-in Customer downloads a correctly signed pass showing their name and balance. The
demo: with `points_pass_enabled` on, the Profile's points card shows Apple's badge; tapping it
on an iPhone opens the Add sheet with the Mpillow pass. This slice's pass does not update yet.

## What to build

- **Glossary and ADR.** Add **Points pass** to CONTEXT.md (Loyalty points): what it shows, that
  it changes nothing, the words it must not use. Write the ADR (next free number) with the
  PRD's three owner decisions and "what it must never do".
- **Dependency:** `passkit-generator`. The owner reviews `package.json`.
- **Migration:** `points_passes` (serial number, `customer_id` unique and cascading,
  `changed_at`, `pushed_balance`, `created_at`); RLS on, no policies, server-only. The setting
  `points_pass_enabled`, seeded false.
- **The builder** in `lib/points-pass/`: takes the Customer's first name and balance, returns
  the `.pkpass` bytes. `storeCard`; the fields, back and colours are in the PRD. No `barcodes`,
  no `expirationDate`, no relevance. The web-service keys are added by slice 03.
- **Images:** icon, logo and strip at @1x, @2x and @3x (icon 38 pt square, logo up to 160 × 50
  pt, strip 375 × 144 pt), made with `sharp` from the existing logo. The strip is new artwork
  for the owner to approve.
- **Route:** `GET /api/account/points-pass`, Node runtime. Needs the customer session; refuses
  partners, points not live, and the setting off. One exception for slice 05's test: while the
  setting is off it still serves a Customer whose email is an Owner's Staff login. Creates the Customer's `points_passes` row on
  first use. Answers `application/vnd.apple.pkpass`.
- **The button** on `components/account/points-card.tsx`: Apple's badge, unmodified, as a plain
  link, with Apple's clear space. iPhone, iPad and Mac see the badge; other devices see "Open
  this page on your iPhone to add your points to Apple Wallet." The device is read on the
  server.
- **Copy** in the site's message files; the trademark line where the page has legal text.
- Preview the Profile with the **preview** skill, desktop and phone, and send the screenshots.

## Checks left behind

- `lib/points-pass/build.test.ts`: with a throwaway self-signed certificate, the built archive
  unzips to the expected files, every manifest hash matches its file, and the signature
  verifies against the manifest. Changing one byte of `pass.json` must fail it.
- A test that the route refuses a partner, a signed-out visitor and the setting off,
  and serves an Owner's own Customer while it is off.
- A test that no customer-facing string in this slice contains "member", "tier", "rewards" or
  "store credit".
- `points-pass-certificate.check.ts`: reads the three secrets and prints the Pass Type ID and
  expiry; says so plainly when they are not set, never passes.

## Acceptance criteria

- [ ] The balance on the pass equals `points_balance(customer).available` at download.
- [ ] Nothing writes to `points_ledger`.
- [ ] The button is absent while points are off or `soon`, and for partners.
- [ ] The pull request says it touches money and records the `reviewer` verdict.
