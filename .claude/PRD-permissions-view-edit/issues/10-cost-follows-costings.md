# Slice 10 — Cost price follows Costings everywhere

Type: AFK
Parent: PRD `permissions-view-edit`
Triage: ready (owner, 2026-11-22: "Costings box" controls cost price everywhere). Reads can start now; writes move to `costings-edit` after slice 06.
Status: done 2026-12-21 (reads and `costings` writes; reviewer verdict: done, no findings). Moving the writes to `costings-edit` stays with slice 06.
User stories covered: 9
Owner review: **money**. Costings, product variant prices and margin, so it needs the `reviewer` subagent.

## What to build

Every server path that sends cost price, cost-based margin or COGS to an Admin Panel page sends it only to a Member with `costings`. Anyone else gets `null`, and the page renders nothing in its place. Writes that set cost refuse without `costings`, and without `costings-edit` once slice 06 has landed.

| Where | Today | Change |
|---|---|---|
| Inventory: `getInventoryCostingState` (`inventory/actions.ts:418-422`) and the item editor's cost writes (`:569`, `:596`) | `inventory` | Read: `costCents: null` without `costings`. Write: ignore or refuse `costPrice` without `costings`. **A separate pull request is already in flight for this, following PR #459.** |
| Products: variant cost (`products-client.tsx:139`, `[id]/product-editor-client.tsx:1241`; `/api/shop/products/[id]/variants*`) | `products` (Marketing holds it on live data) | The server omits `cost_price` without `costings`; the variant cost input is hidden; the variant routes refuse `cost_price` without `costings`. |
| Push to Products dialog (`components/settings/push-to-products-dialog.tsx:74,92`) | `inventory` + `products` | The margin warning needs cost, so it shows only with `costings`; `cost_cents` comes from the server, not the client. |
| Analytics › Sales & margin (`SalesTab.tsx`, `MarginBreakdownVisx.tsx`) | `analytics` | Margin and COGS series omitted without `costings` (decision 7). |
| Any other `cost_price` / `unit_cost` / `total_cost` reaching a page | — | Found by `grep -rn "cost_price\|unit_cost\|total_cost\|costCents"` over `app/` and `lib/`, and listed here as it is worked |

The browser read of `item_prices` is already Costings-only in the database (`admin_has_permission('costings')`, PR #459).

## Acceptance criteria

- [x] Each path in the table has a test: a context without `costings` gets `null` cost and margin, and with it gets the value.
- [x] The tests are shown failing on the old code.
- [x] Variant routes: a PATCH with `cost_price` from a role without `costings` is refused (403), or the field is dropped. Pick one, test it, and say which. **Refused (403)**, 0 included; a PATCH that leaves cost out or sends `null` is served and keeps the stored cost.
- [x] Preview screenshots of Inventory, the product editor and Analytics › Sales & margin as a role without `costings`: no cost or margin anywhere, and no "$0".
- [ ] `reviewer` subagent verdict recorded.

## Built

Most of the table landed on 2026-11-22, before this slice was picked up: PR #467 (Inventory, Products, the product editor, variant routes, Add from Inventory and its dialog, the Discounts editor) and PR #471 (Orders cost at sale and margin, Analytics › Sales). Their tests: `inventory/__tests__/cost-visibility-actions.test.ts`, `inventory-page-cost.test.tsx`, `api/shop/products/__tests__/variant-cost-visibility.test.ts`, `from-inventory-cost.test.ts`, `components/settings/__tests__/push-to-products-cost.test.tsx`, `products/[id]/__tests__/product-editor-cost.test.tsx`, `analytics/__tests__/sales-cost-visibility.test.tsx`, `orders/__tests__/order-cost-visibility.test.tsx`, `lib/auth/__tests__/admin-can-see-cost.test.ts`. Google Ads' margin after ad spend follows `costings` too (`google-ads-actions.test.ts`).

Found by the grep and built here: the **Audit log** showed cost in a change's before and after (Add from Inventory's `cost_cents`, Costings service fees' `costPrice`) to any role with `audit-log`. It now drops cost price, cost at sale, COGS and margin keys for a role without `costings` (`auditWithoutCost`, `audit-log/__tests__/audit-log-cost.test.tsx`).

Checked and clear: Results routes and pages (MSRP only), Staff orders quote and options, Customers, Returns, Configure, Costings (its own key).

## Blocked by

- None for the reads. Slice 06 for moving cost writes to `costings-edit`.
