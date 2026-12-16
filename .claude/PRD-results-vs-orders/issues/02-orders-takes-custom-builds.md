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
- The Order page links to its Result ("Customisation"), if it does not already.

## Acceptance
- Test: the filter returns Orders with a `result_id` and no others, with and without a status.
- The written list, with nothing unplaced, in the pull request.
- Preview screenshots of the Orders list (filter on) and one custom Order page.
