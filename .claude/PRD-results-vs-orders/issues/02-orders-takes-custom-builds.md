# 02: Orders takes custom builds

Parent: `../results-vs-orders-prd.md`, section "Orders takes what Results gives up".
Type: AFK. Blocked by: none. Read `docs/data-flows/` before touching order code.

## Build
- First write down what the Results tabs *To build* and *Shipped* show per row today, and where
  each item is on the Orders page. Build only what is missing.
- Orders list: a filter *Custom builds* (Orders with a `result_id`), combinable with the status
  filter and kept in the request the page already makes.
- A custom Order's row shows its build spec (product, size, tier), one line for a **Paired
  build**.
- **Needs attention (owner, 2026-12-17):** an Order with `needs_attention` shows it on its list
  row and its page, and the list has a *Needs attention* filter. The Orders entry in
  `components/settings/settings-sidebar-nav.tsx` carries a red count of the paid ones (`paid_at` set; owner, 2026-12-17), built
  the way the Results count is, and links to the list with the filter on. Check first where
  the flag is set and cleared, and that Staff can clear it from the Order page.
- The Order page links to its Result ("Customisation"), if it does not already.

## Acceptance
- Test: the filter returns Orders with a `result_id` and no others, with and without a status.
- Test: the sidebar count equals the *Needs attention* filter's count of paid Orders; an unpaid
  flagged Order is not counted; a cleared flag drops out of both.
- The written list, with nothing unplaced, in the pull request.
- Preview screenshots of the sidebar, the Orders list (each filter on) and one custom Order page.
