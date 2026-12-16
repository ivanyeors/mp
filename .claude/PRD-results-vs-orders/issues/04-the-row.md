# 04: The row

Parent: `../results-vs-orders-prd.md`, section "Row".
Type: AFK. Blocked by: 03. Files: `app/[lang]/settings/results/results-client.tsx` and its
phone list.

## Build
- Columns: Customer, Build, Channel (with **Location** for *In store*), Status, Amount, one
  action button. Status text per tab: the wait ("Hold ends in 2 days", red at 1 day, "Waiting 3
  days"), the drop reason, or the Order number and status.
- The action per row: **Assign build** (opens the Result at assignment), **Open order**,
  **Request payment** (the existing row action), and on a Dropped row with an email, **Send
  continue link** once `results-to-customer` slice 05 exists (until then, **Open**).
- Gender, Age group, Shoulder, Measured by and ID leave the row; they stay on the Result page.
  Check that Measured by can be set on the Result page before removing its column; add it
  there if it cannot.
- ***Send to Telegram* is kept (owner, 2026-12-16)**, unchanged in what it does
  (`sendToTelegram` in `results-client.tsx`: `isFinal: true`, once per Result).
  - *To do* row: a second button, *Send to Telegram*, reading *Sent to group* once
    `is_final`.
  - Other tabs: in the row menu. Bulk bar: kept, with *Set location*.
  - Today it refuses with "Choose who measured before sending to Telegram" when Measured by is
    empty. With the column gone, that press opens a "Who measured?" dialog (the same options),
    saves the choice, then sends. The bulk send asks once and applies it only to the selected
    rows that have none.
  - A **Paired build** row sends its anchor, as today.
- The phone list shows Customer, Build, Status and the action.

## Acceptance
- Preview screenshots at desktop (1440px, nothing cut off) and phone width, every tab.
- Test: a send with no Measured by asks, saves and sends once; a row already sent cannot be
  sent again; the bulk send skips sent rows.
- Test on the pure function that picks a row's status text and action from its bucket, stage
  and reason.
