# 0079: Public pages are saved, and dropped when a table they read is written

Status: accepted, 2026-12-23

## Decision

A public page that shows every visitor the same thing is made once and served
from the page cache. It is made again when a table it read is written, or 60
seconds after it was made.

- `app/[lang]/layout.tsx` sets `revalidate = 60`. A page under it is saved
  unless it reads cookies, headers or search parameters. A page about the
  person asking says `dynamic = "force-dynamic"` itself.
- Every server Supabase client fetches through `lib/supabase/tagged-fetch.ts`.
  A read tags the page with `db:<table>`; a successful write to a table in
  `lib/cache/public-tables.ts` drops every page with that tag, whichever route,
  action, webhook or job wrote it. No writer has to remember to. A write that
  changes only draft columns (`DRAFT_COLUMNS` there) drops nothing. A writer
  whose rows cannot show that sends the `DRAFT_ONLY` header.
- `<html>` is in `components/site-document.tsx`, below the language segment.
  The root layout must not read the request: that makes every page render per
  visit.
- A saved page cannot read a query string. `lib/routing/search-param-pages.ts`
  names the parameters that change a page, and the proxy sends a request with
  one to a route beside the page that renders per request.
- A page whose read failed shows the fallback it always had (built-in copy, an
  empty list, "Something went wrong" in the shop, a 404 for one product or
  post) and is saved for one second at most, so the next visit tries again. A
  build does the same, and passes. This also replaces the last good page when
  the 60-second refresh is what failed, as a page rendered per visit did.
- `pnpm build` ends with `scripts/perf/static-routes.mjs`. It fails the build
  when a route not in `lib/routing/saved-routes.json` is saved, because that route may show one
  person's data. A listed route that went per request is a warning.
  `static-routes.test.ts` holds every page on disk to the same list without a
  build.
- A page keeps no `loading.tsx` of its own when it is saved: that would send its
  content after a placeholder. `components/skeletons/skeleton-on-click.tsx`
  shows one when a followed link has to wait. The per-request page beside it
  has one, except while a filter is changed on the page itself: what is shown
  then stays until the new results are in (`unless-filtering.tsx`).
- A browser tab keeps its own copy of a saved page it fetched, for 30 seconds:
  the least Next accepts (`staleTimes.static`). `components/followed-links.tsx`
  empties those copies when Staff follow a link out of the Admin Panel, so they
  see their edit. The failure pages (a 404, the shop's error, an empty blog)
  carry a marker. When a link followed in this tab leads to one at a saved
  address (`lib/routing/saved-routes.ts`), `lib/routing/failed-page.ts` asks the
  server once more, after the second the server keeps a failure. When one at a
  saved address is left, by a link or by Back, it empties the copies once the
  next page is open: at once for an error, and for a 404 only if the server now
  has that page. A 404 on a page made per request is always true and
  gets neither. Back and Forward show what the tab last showed, however old,
  as they did before pages were saved.

## To make another page saved

1. Remove what reads the request, or move it into the browser.
2. If a query string changes it, add the parameter and a per-request route.
3. Add the route to `lib/routing/saved-routes.json`, and build. The guard
   names any table missing from `public-tables.ts`.
4. Views and database functions go in the maps there; `public-tables.check.ts`
   holds them to the migrations.

## Consequences

- A change made outside the app (the Supabase dashboard, a script) shows after
  60 seconds, to the second visitor. So does one the app makes at the moment a
  page is being remade, because the remake may have read the old value.
- The appointment settings (home visits on or off) are also kept for 60 seconds
  in their own store (`lib/appointments/settings-store.ts`), and the two clocks
  can follow each other. So a change to them made outside the app can take about
  two minutes to show. One saved in the Admin Panel still shows at once.
- Every saved page shows the home visits link, so every saved page reads
  `site_settings`: any write to that table remakes all of them on their next
  visit.
- A page nobody has opened for a day is made before it is shown
  (`expireTime`), so a staged build promoted days later shows no old price.
- A fallback that looks like a normal page (the home page's or the FAQ's built-in
  copy) can stay in one browser tab for those 30 seconds after the database is
  back. So can an old price, for a visitor who fetched it just before a change.
- The one-second limit is set on a store inside Next, which has no public way to
  do it. `lib/supabase/next-version.check.ts` fails on a Next version that
  `freshness.mjs` has not passed on.
- `pnpm checks --live scripts/perf/saved-pages.check.ts`, given `SAVED_PAGES_URL`
  and `SAVED_PAGES_DB_URL`, proves this against a
  production build on the preview's database. It runs the four scripts:
  `freshness.mjs`, `static-pages-browser.mjs`, `staff-edit-browser.mjs` and
  `tab-copy-browser.mjs`.
