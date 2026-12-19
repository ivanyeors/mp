# 12 — A Retention tab on Analytics: the lifecycle chart and returning customers

**Issue:** not filed
**Type:** AFK
**Status:** in progress (2026-12-19)
**Blocked by:** none (03 and 06's headline are built)
**Labels:** `enhancement`, `P2`, `area:admin`, `area:analytics`

## Goal

The owner asked (2026-12-19) to move the *Customer lifecycle* chart and the *Returning customers*
card off the Customers page, onto Analytics, in a new tab if needed. They answer one question the
existing Analytics tabs don't: where each customer is now, and who comes back. The Customers page
keeps only what finds a customer (slice 13).

The demo: Analytics shows a sixth tab, *Retention*, asking *Where is each customer now, and who
comes back?*. It shows the lifecycle chart open, one row per stage, and the Returning customers
cohort table under it. Choosing *At risk* opens the Customers list filtered to At risk.

## What to build

- **The tab.** `app/[lang]/settings/analytics/tabs.ts`: `retention` after `customers`, label
  *Retention*, question *Where is each customer now, and who comes back?*. `?tab=retention` opens it.
  `analytics-ui.check.ts` asserts the tab list; update it.
- **The data.** A server action (`"use server"`, its own file in the analytics folder) guarded by
  `assertAdmin("analytics")` that returns `getLifecycleSummary()` and `getReturningCustomers()`
  (`lib/crm/*-server.ts`, unchanged). Both already return `null` on failure. Load it when the tab
  mounts, as the other tabs do. No new SQL, no migration.
- **The lifecycle card.** Reuse `LifecycleChart` from `app/[lang]/settings/customers/lifecycle-card.tsx`
  inside a card that is always open (no collapse toggle) and keeps the InfoTip. A stage row is a
  link to `/settings/customers?stage=<stage>` (build the query with `customerFilterParams`, as
  `stageHref` does today) only when the viewer also has the `customers` permission. Without it the
  rows are plain, not links, and the copy does not say "choose a stage". `LifecycleChart` needs
  that option: add it there. Rewrite any copy that says "the list below", since there is no list on
  this page.
- **The returning card.** Render `ReturningCustomersCard` as it is.
- **The period.** Neither card follows the period picker. Say so once on this tab, under the
  question. Update the Analytics InfoTip ("Five views…") to say six, and that Retention keeps to
  today and to first-purchase months.
- **States.** Loading shows skeletons. A `null` part shows a one-line "Couldn't load …" in its card,
  not a blank and not zero. With no customers the lifecycle card says so.
- **Docs.** `CONTEXT.md` (the *Lifecycle stage* entry says the chart is "on the Customers page") and
  `06-retention-numbers.md` ("A *Returning customers* card on Customers (list tab)" in *As built*)
  say where they live now. Leave `README.md` alone: the orchestrator updates it.

## Out of scope (other owners)

- Do not edit `customers-client.tsx`, `customers/page.tsx`, `customers-page-tabs.tsx` or
  `segments-row.tsx`. Slice 13 is rewriting them at the same time, and it removes both cards from
  the Customers page.
- Do not move or rename `lifecycle-card.tsx`, `returning-customers-card.tsx` or `stacked-bar.ts`.
  The orchestrator moves them into the analytics folder after both slices merge. Import them
  from `../customers/…` for now.
- No new metrics from slice 06's list.

## Acceptance criteria

- [ ] `?tab=retention` opens a *Retention* tab after *Customers*, with the question above.
- [ ] The tab shows the lifecycle chart, open, with one row per stage in funnel order, and the
  Returning customers card under it.
- [ ] With `customers`, each stage row links to the Customers list filtered to that stage. Without
  it, no row is a link.
- [ ] The action refuses a caller without `analytics`.
- [ ] A failed read shows "Couldn't load", never zero or a blank card.
- [ ] Desktop and phone screenshots: six tabs fit or scroll on a 390 px phone without widening the
  page, and both cards read correctly.
