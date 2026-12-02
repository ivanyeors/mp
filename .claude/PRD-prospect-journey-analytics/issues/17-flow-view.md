# Slice 17 — Flow view: where journeys start and end

Type: AFK  
Parent: PRD `prospect-journey-analytics` (`.claude/PRD-prospect-journey-analytics/prospect-journey-analytics-prd.md`)  
User stories covered: 8, 9, 14 (read a new way); amends the viz behind 3 and 6  
Status: built (no migration)

## Why

The owner asked (2026-12-02) for a better way to see who starts where, who ends where, and where
they drop off: on real traffic the transition graph had become one wide row of nodes under a
web of edges. The cause is in its shape, not its styling. One node per page means every page is
linked to most others, the layout ranks a page by its longest path from an entry, and the
Drop-off sink gathers an edge from every page, so inflow, outflow and Drop-off cannot be read off
a node.

## What was built

- **Flow** is the default view of Prospect journey: a Sankey-style chart with one column per
  step of a **Visit**. Reloads of the same page fold into one step.
  - **From entry**: Entry source → Landing page → 2nd page → … Bar height is Visits. The red end
    of a bar is the share whose Visit ended there (**Drop-off**); green is **Converted** (with
    Include converted); grey is a Visit still open, or one that went on past the last column.
  - **To exit**: … → Page before → Last page → Outcome. The coloured end of a bar is the share
    that started there.
- **Top 5 a column, the rest as Other** (3, 5 or 8). Five columns of six bars replace sixty nodes.
- **Follow a bar.** Hover or pick a bar and every band shows only the Visits that passed through
  it, on each step before and after, from whole routes rather than from page-to-page counts.
- **A picked bar lists top 5 with %**: Came from, Went next (Drop-off among them), Top journeys
  through here. Other lists the pages or sources inside it.
- **With nothing picked**: where Visits drop off by step, and the top 5 whole journeys.
- **Page map** is the transition graph as it was, one switch away: one node per page, loops,
  **Section dive**, **Expanded node** dig-in. Its expanded Entry source and grouped-page nodes
  now also list the top 5 with % (`GROUP_DETAIL_TOP`).
- Filters as before: Entry source, new or returning **Visitors**, countries, Include converted,
  Group blog posts. Colour by country stays in Page map.

## Where

- `lib/analytics/journey/flow.ts`: `collectFlowPaths`, `buildStepFlow`, `flowThrough`,
  `flowNodeDetail`, `topFlowJourneys`, `layoutStepFlow`. Pure; no database.
- `loadJourneyFlowFromDb` (`aggregates.ts`) and the `getProspectJourneyFlow` action: the same
  rows, filters and `analytics` permission as the transition graph.
- `ProspectFlowCard.tsx` (Flow), `ProspectJourney.tsx` (the switch), `ProspectJourneyCard.tsx`
  (Page map, unchanged but for the header slot and the top 5).

## Acceptance criteria

- [x] A page a Visit returns to appears again in the later step and never as a back-edge
      (`journey-flow.test.ts`, "returns to").
- [x] Every bar's Visits equal what came in and what went on plus what ended there, in both
      directions (`assertConserved`).
- [x] A Visit that continues past the last column is not counted as a Drop-off.
- [x] Following a bar counts only the Visits on whole routes through it.
- [x] An expanded node lists its top 5 with shares and counts the rest, in Flow and in Page map
      (`journey-flow.test.ts`, `entry-nodes.check.ts`).
- [x] Small bars keep a row tall enough for their label; a narrow screen scrolls sideways inside
      the card, never the page.
- [x] Screenshots at desktop and phone width on sample data (`preview shoot
      "/settings/analytics?tab=traffic"`).

## Not in this slice

- Sections inside Flow (use **Section dive** in Page map).
- Colour by country in Flow.
- Raising the 6-step ceiling (`FLOW_MAX_STEPS`), or cohort filtering of Converted Visits, which
  the transition graph does not do either.
