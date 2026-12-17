# 05: Queue behaviour

Parent: `../results-vs-orders-prd.md`, section "Queue behaviour".
Type: AFK. Blocked by: 03.

## Build
- The tab, search, source and order filters are read from and written to the URL. No tab in
  the URL opens *To do*, or *Waiting on customer* when *To do* is empty.
- *To do* and *Waiting on customer* sort longest-waiting first (a hold by its end date); *Done*
  and *Dropped* newest first.
- The sidebar badge (`components/settings/settings-sidebar-nav.tsx`) equals the *To do* count
  and links to that tab. Find why today's badge and tab counts differ (rows against pairs is
  the guess) and make both use one count function.
- Telegram alerts that link to Results link to the tab the alert is about.

## Acceptance
- Tests: URL to view state and back; sort order per tab; badge count equals the *To do* count
  for the same rows, pairs included.
- Preview screenshot of the sidebar and the page opened by a URL with a tab and a filter.
