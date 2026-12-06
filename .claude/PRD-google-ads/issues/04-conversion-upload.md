# Slice 04 — Conversion upload: paid Orders → Google Ads (Data Manager API)

Type: AFK
Parent: `.claude/PRD-google-ads/google-ads-prd.md`
Blocked by: none

Reads Orders; writes none. Do not touch the Stripe webhook or any path in `.claude/rules/money.md`.

## Build

- Migration `<ts>_ad_conversion_uploads.sql`: `ad_conversion_uploads` (`order_id uuid` unique,
  references orders, `platform text`, `click_id_kind text`, `status text`
  (`sent | failed | skipped`), `attempts int`, `last_error text`, `sent_at timestamptz`,
  `created_at`). RLS like slice 02's table.
- `lib/google/data-manager.ts`: `ingestEvents` against the Data Manager API with the service
  account (check Google's current docs for the scope and request shape; record the doc URL in a
  `ponytail:` comment only if a shortcut is taken). Destination: `operating_account` = the Google
  Ads customer, conversion action id from env. Event: `ad_identifiers.gclid` / `gbraid` / `wbraid`,
  `transaction_id` = Order number, `event_timestamp` = `paid_at`, `conversion_value` = Order
  total, `currency` = `SGD`, and `user_data` with the Order email normalised and SHA-256
  hashed exactly as Google's current Data Manager docs specify (trim, lowercase, and any
  provider-specific rule they list). The readable email never leaves the server and is never
  logged; `ad_conversion_uploads` stores no email or hash.
- Privacy copy, in this same PR (UI copy; owner reviews): `app/[lang]/privacy-policy/page.tsx`
  gains an advertising-measurement item: when someone arrives from a Google ad and later buys,
  we send Google the ad click identifier, the order value and time, and a one-way hashed form
  of their email so Google can tell which ads led to purchases; Google receives no readable
  email. Add Google Ads to the service providers in section 6. The notice bar
  (`components/analytics/analytics-notice-bar.tsx`) says visit data is also used "to measure our
  ads". Plain, short, no legal claims beyond what the code does.
- `lib/analytics/ad-conversions/upload.ts`: `runConversionUploadFromEnv(admin, now)`: unset
  `GOOGLE_ADS_CUSTOMER_ID` or `GOOGLE_ADS_CONVERSION_ACTION_ID` → skipped. Otherwise pick paid
  Orders from the last 30 days with no `sent` row whose Visit that paid, or any Visit of the same
  person (`lib/analytics/journey/first-touch.ts` grouping: Customer or email, never device
  signals) in the 90 days before `paid_at`, carried a Google click id; use the latest such click; send
  in one batch (respect the API's per-request limit); record each as `sent` or `failed` with the
  error. A `failed` row retries next run, up to 5 attempts. Orders paid more than 90 days after the
  click are `skipped` (Google rejects them).
- Chain in `results-sla` beside slice 02, own try/catch.
- Expose `lastUpload` (latest `sent_at`, counts of sent and failed in the last 30 days) for slice 03.

## Acceptance criteria

- [ ] Request-building test: the exact JSON for a gclid Order and a wbraid Order; value is the
      Order total in SGD; timestamp is `paid_at`, not `created_at` (test fails on the wrong field)
- [ ] Hashing test: `" Jane.Doe@Example.COM "` hashes to the SHA-256 of the normalised form
      Google specifies (fixed expected hex in the test); an Order with no email sends the click id
      alone; no log line or table column holds the email or hash (test or check)
- [ ] Cross-device test: click on Visit A, purchase on Visit B of the same Customer within 90 days
      → sent with A's click id; a different person's click on the same device is not used
- [ ] Privacy policy and notice bar copy updated in this PR
- [ ] Selection test: no click id → not sent; `fbclid` only → not sent; already `sent` → not sent
      again; `failed` with 5 attempts → not retried; click older than 90 days → `skipped`
- [ ] API error → rows `failed` with the message; nothing marked `sent` (test with a stubbed fetch)
- [ ] Not configured → no network call (test)
- [ ] No file under `.claude/rules/money.md` paths changed (state the `git diff --stat`)
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm checks` green in CI
