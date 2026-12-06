# 04 — Saving a Result's measurements must not wipe the customer's notes

Type: AFK · Blocked by: — · Files: `app/api/mp-config/responses/route.ts` and its tests

Found in slice 03's review; older than this PRD. Owner asked for it to be
fixed (2026-12-06).

Staff press Save on `/settings/results/[id]`. The client posts the
measurements draft (name, gender, the four lengths, …) to
`POST /api/mp-config/responses`. The route's schema defaults `notes` to `""`
(~line 206) and merges `{ ...storedData, ...parsed }` (~lines 321-323), so a
Result whose `data.notes` holds what the customer wrote ends up with
`notes: ""` and the "Customer notes" tile on the page disappears.

## Build

- Fix it in the route, not the client (slice 03 is editing
  `result-detail-client.tsx` right now; do not touch files under
  `app/[lang]/settings/results/`).
- A save that does not send a key must leave that key's stored value alone.
  Check every other schema default in that handler for the same loss (any
  field defaulted to "" / null / false that then overwrites a stored value on
  merge), and fix each one you find; list them in your reply.
- An explicit value still wins, including an explicit empty string where the
  caller really means to clear a field. Creating a new Result must behave as
  it does today (find every caller of this POST and confirm).

## Acceptance

1. Route test that fails on today's code: a stored Result with `data.notes`
   set, saved with a body that has no `notes`, keeps its notes. Same for any
   other defaulted key you fixed.
2. Route test: an explicit `notes: ""` clears it; a create with no notes
   behaves as before.
3. Existing tests for this route and its callers pass; `pnpm lint` clean on
   touched files, `eslint-suppressions.json` not grown; tsc clean.
