# 13 — The top of the Customers list: search first, stage chips, Segments on one line

**Issue:** not filed
**Type:** AFK
**Status:** **built** (2026-12-19)
**Blocked by:** none (builds most of 04; runs beside 12)
**Labels:** `enhancement`, `P2`, `area:admin`

## Goal

The owner asked (2026-12-19) to rethink the top of the Customers page so that finding a customer
is quick. Today the search box sits under the *Customer lifecycle* card, the *Returning customers*
table (about 20 rows) and the Segments row, which wraps to five lines with 21 Segments. On a
desktop that puts it about 1,250 px down; on a phone it is further still. The two cards move to
Analytics (slice 12).

The demo: open Customers and the first thing under the tabs is the search box. Under it is one row
of stage chips, *All 2,186 · Lead 540 · New 1,040 · Loyal 344 · At risk 85 · Lost 12*, then
one line of Segments, then the list.

## What to build

Top of the *Customers* tab, in this order:

1. **Toolbar (first).** The search box, now wider (it grows; cap it near `max-w-xl` on desktop),
   then sort (desktop, as now) and *Filters*. It gets `type="search"` and the accessible name
   *Search customers*. A clear (×) button shows while it holds text, and does what clearing the
   search chip does. Search still covers name and email only: the placeholder stays truthful.
2. **Stage chips** (slice 04, without *Email this stage*). One chip for *All* and one per stage in
   `LIFECYCLE_STAGES` order. Each shows the label and its count from the `LifecycleSummary` that
   `page.tsx` already loads (`getLifecycleSummary`). A chip is an `<a>` to
   `/settings/customers?stage=<stage>`. A plain click filters in place, as the lifecycle card's rows
   do today (`chooseStage` / `stageHref` in `customers-client.tsx`). Choosing the active chip again,
   or *All*, clears the stage filter.
   - The chip for the one stage the list is filtered to shows as active, with `aria-current`.
     *All* is active when there is no stage filter. When the Filters page set several stages or a
     sub-status, no chip is active.
   - The chip's title gives the stage's short rule (`LIFECYCLE_STAGE_SHORT_RULE`). It shows a small
     colour dot per stage, taken from `lifecycle-stage-badge.tsx`'s tints. Do not import from
     `lifecycle-card.tsx`: slice 12 owns it and it is moving.
   - The summary failed (`null`): the counts read "—", never 0, and the chips still filter. The
     row is left out when there are no customers at all.
   - On a phone the row scrolls sideways and never widens the page, with touch targets of at least
     44 px, as the Segments row does.
   - At the row's end, for a viewer with `analytics`, a small link *Lifecycle and retention* to
     `/settings/analytics?tab=retention` (slice 12's tab). `page.tsx` passes the href, or nothing.
3. **Segments, collapsed.** By default show the first 5 live Segments. If the chosen Segment is not
   among them, show it too. Then a *+N more* button that expands to show them all (wrapping on
   desktop), and *Show fewer* to collapse again. *Save as Segment*, *Update …*, *Save as new* and
   *Email this Segment* work as now. The phone keeps its sideways scroll.
4. The active-filter summary, then the list, unchanged.

Header (`customers-page-tabs.tsx`): the two outline buttons *Import from Shopify* and
*Import fittings* become one outline *Import* button with a menu. Its items are *Customers from
Shopify* and *Fittings*, each shown only with its href, as now. Nothing else in the header changes.

Remove from the Customers page: `LifecycleCard` and `ReturningCustomersCard` (the render, the
imports and the `returning` prop), and `getReturningCustomers()` in `page.tsx`. Keep
`getLifecycleSummary()` for the chip counts.

## Out of scope (other owners)

- Do not edit `lifecycle-card.tsx`, `returning-customers-card.tsx`, `stacked-bar.ts`, anything under
  `app/[lang]/settings/analytics/`, `CONTEXT.md`, `06-retention-numbers.md` or `README.md`. Slice
  12 and the orchestrator own them. Leave `lifecycle-card-render.test.tsx` as it is.
- No search on phone numbers: it needs a migration of `customer_overview.search_text`.
- No *Email this stage* (04's campaign hand-off).

## As built (2026-12-19)

- `customers/stage-chips.tsx` draws the chips. `customers-client.tsx` orders the tab as toolbar, chips,
  Segments, filter summary, list. `segments-row.tsx` collapses to 5 (plus the chosen one).
  `customers-page-tabs.tsx` has the one *Import* menu.
- The placeholder is *Search name or email*: the longer one was cut off on a 390 px phone.
- With long Segment names, five chips can take two lines on a desktop; that is the fixed count,
  not a measurement.
- On a phone the chosen stage chip is scrolled into view (a ref callback, no effect).
- **Tests:** `customers/__tests__/customers-list-top-render.test.tsx`,
  `customers-list-top-mount.test.tsx`; `import/__tests__/page-gate.test.tsx` checks the menu.

## Acceptance criteria

- [x] On the Customers tab the search box comes before the stage chips, the Segments and the list.
  Neither *Customer lifecycle* nor *Returning customers* renders on the page.
- [x] The stage chips show *All* and the five stages in order, with counts from the summary, and
  "—" when it failed.
- [x] Choosing a chip filters the list to that stage and marks it active. Choosing it again or
  *All* clears the filter. Each chip's href opens the same filter.
- [x] With more than 5 Segments, 5 show plus the chosen one and *+N more*, which expands to all.
- [x] The clear (×) button empties the search and the list returns to unfiltered.
- [x] *Import* is one menu with the items the viewer may use.
- [x] `04-stage-chips.md` says what is built and that *Email this stage* is still to build.
- [x] Desktop and phone screenshots: on a phone the search box is on the first screen, and the
  chip row scrolls sideways without widening the page.
