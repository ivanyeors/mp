# Results: one view for a Paired build

Owner request, 2026-12-06. Staff-facing only (Settings → Results). No schema,
money, email or status-machine change: a **Paired build** stays two **Results**
(ADR 0026), each assigned on its own. This PRD changes how Staff see them.

## Problems (from the owner's phone screenshots)

1. Nothing on a Result's page or its queue row says whether it is the Mpillow
   or the Mbolster.
2. A pair shows as two unrelated queue rows; the Mbolster's row has no gender,
   age or shoulder, so it reads as a broken record.
3. The Mbolster's page shows an empty customer-details form and "No
   suggestion. The rules need answers this Result doesn't have…", because
   `loadMpConfigResponseDetail` runs the Premium Mpillow graph on every Result,
   bolster included. The answers live on the anchor.
4. The Mpillow's page says only "Paired build … Open the Mbolster": Staff
   can't see the Mbolster's length, case, filling or status without leaving.
5. Measurements are cm only; Staff measuring US customers think in inches.

## Decisions

- The pair is combined in the UI, not the data: one queue row per pair, and
  one detail view with an Mpillow / Mbolster switcher (two routes, one strip).
- A companion shows its anchor's customer details read-only; they are edited
  on the Mpillow.
- An Mbolster (paired or not) never shows the pillow suggestion. It shows its
  own: suggested length and where it came from.
- cm stays the stored unit. Inches is a display and entry preference kept in
  the browser.

## Slices

See `issues/`. 01 and 02 run in parallel; 03 builds on 01 (same file).
