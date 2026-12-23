# 0077: Public pages are saved, and dropped when a table they read is written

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
  action, webhook or job wrote it. No writer has to remember to.
- `<html>` is in `components/site-document.tsx`, below the language segment.
  The root layout must not read the request: that makes every page render per
  visit.
- A saved page cannot read a query string. `lib/routing/search-param-pages.ts`
  names the parameters that change a page, and the proxy sends a request with
  one to a route beside the page that renders per request.
- A read the database did not answer is never saved. While the site runs, the
  last good page stays up. During a build, that route renders per request until
  the next deployment, and the build passes.

## To make another page saved

1. Remove what reads the request, or move it into the browser.
2. If a query string changes it, add the parameter and a per-request route.
3. Add the route to `scripts/perf/static-routes.mjs`, build, and run it. It
   names any table missing from `public-tables.ts`.
4. Views and database functions go in the maps there; `public-tables.check.ts`
   holds them to the migrations.

## Consequences

- A change made outside the app (the Supabase dashboard, a script) shows after
  60 seconds, to the second visitor. So does one the app makes at the moment a
  page is being remade, because the remake may have read the old value.
- A page nobody has opened for a day is made before it is shown
  (`expireTime`), so a staged build promoted days later shows no old price.
- `scripts/perf/freshness.mjs` and `scripts/perf/static-pages-browser.mjs`
  prove both halves against a production build on the preview's database.
