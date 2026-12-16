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
  *Send to Telegram* and *Set location* stay in the row menu and the bulk bar. Check that
  Measured by can still be set on the Result page before removing its column.
- The phone list shows Customer, Build, Status and the action.

## Acceptance
- Preview screenshots at desktop (1440px, nothing cut off) and phone width, every tab.
- Test on the pure function that picks a row's status text and action from its bucket, stage
  and reason.
