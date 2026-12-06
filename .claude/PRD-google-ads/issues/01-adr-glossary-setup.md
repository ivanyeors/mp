# Slice 01 — ADR 0062, glossary, owner setup guide

Type: AFK (docs only)
Parent: `.claude/PRD-google-ads/google-ads-prd.md`
Blocked by: none

## Build

- `docs/adr/0062-google-ads-spend-and-conversions.md`: the PRD's Decisions as an ADR in the house
  format (Decision, Considered options, Consequences). Considered and rejected: Google Ads API
  (developer token), BigQuery Data Transfer (billed project), Google's own conversion columns as
  the Orders figure, click ids alone (chosen against by the owner 2026-12-06 for cross-device
  matching; hashed email goes with the privacy-policy disclosure), a third cron.
- In step 4 of the guide: turn on enhanced conversions for leads / "Google Ads API and Data
  Manager uploads" in the conversion settings, and accept Google's customer data terms.
- `CONTEXT.md`, in the Marketing section: **Ad spend** (what an ad platform charged, per campaign
  per day, as the platform reported it; never estimated), **Google Ads Order** (a paid Order whose
  Visit that paid, or first Visit under the switch, carried `gclid`, `gbraid` or `wbraid`),
  **Return on ad spend** (revenue of Google Ads Orders ÷ Ad spend, same period), **Margin after
  ad spend** (gross margin of those Orders − Ad spend), **Conversion upload** (sending a paid
  Order to Google Ads). Each with an _Avoid_ line (e.g. "ROAS from Google's conversion columns").
  Add a pointer from **Entry source** to **Google Ads Order**.
- `docs/google-ads-setup.md`, written for the owner, numbered, plain language:
  1. GA4 Admin → Product links → Google Ads links: link the account, keep auto-tagging on.
  2. Google Ads → Admin → Account settings → Tracking → Final URL suffix:
     `utm_source=google&utm_medium=cpc&utm_campaign={campaignid}`.
  3. GA4 Admin → Property access management: add the service account
     (`GOOGLE_SERVICE_ACCOUNT_EMAIL`) as Viewer. Note the property ID.
  4. Google Ads → Goals → Conversions: new conversion action from an offline source,
     category Purchase, "Use different values", count "Every", set as primary. If the GA4
     `purchase` key event is imported too, set that one to secondary.
  5. Google Cloud (the service account's project): enable the Data Manager API. Google Ads →
     Admin → Access and security: give the service account access (Standard), per Google's
     current Data Manager service-account instructions (link them).
  6. Vercel env vars: `GA4_PROPERTY_ID`, `GOOGLE_ADS_CUSTOMER_ID` (digits only),
     `GOOGLE_ADS_CONVERSION_ACTION_ID`. What each unset one switches off.
  7. How to tell it works: the card's "last synced" and "last upload" lines.
- `.env.example`: the three variables, commented like their neighbours.

## Acceptance criteria

- [ ] ADR, glossary entries and setup guide exist and agree with the PRD's decisions
- [ ] Every env var the code in slices 02 and 04 reads is in `.env.example` and the guide
- [ ] `pnpm checks` passes (docs checks, if any)
