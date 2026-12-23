# Inventory: how stock is recorded, added and shown

How on-hand stock is stored, every way it goes up, and how it reaches the shop,
the configurator. Stock going *down* because someone bought
something is in [purchases-to-inventory.md](purchases-to-inventory.md).

Terms follow `CONTEXT.md`: **Item**, **Composed sellable**, **Variant**,
**Result**, **Order**, **Filling Template**. Code is named by function, not by
line; `./scripts/graphify explain "<function or table>"` gives current
locations, and `graphify-out/DATA_LAYER.md` lists every reader and writer of a
table.

Verified by reading the code at commit `dfe7696` (2026-10-22), not against the
live database.

## The ledger is the only stock record

```mermaid
flowchart LR
  subgraph ledger["inventory_transactions (append-only)"]
    tx["item_id · quantity_signed · reason · metadata"]
  end
  tx -->|"sum per item"| bal["inventory_balances<br/>on_hand"]
  bal --> pb["product_buildable<br/>per pillow size × tier"]
  bal --> bb["bolster_buildable<br/>per length"]
  bom["bom_lines"] --> pb
  bbom["bolster_bom_lines"] --> bb
  pb --> vs["variant_stock<br/>stock_available per Variant"]
  bb --> vs
  bal --> vs
  pv["product_variants<br/>stock_quantity · track_inventory"] --> vs
```

- **`inventory_transactions`** (`0001_inventory.sql`) has one row per movement:
  `item_id`, `quantity_signed` (never 0), `reason`, `metadata` jsonb and
  `created_at`. Nothing updates or deletes rows, and no trigger writes them. An
  Order's `sale` rows are written by the SQL function `deduct_order_stock`. One partial unique index guards in-store Stock out sales
  (`20261028033625_stock_deduction_guards.sql`). Every other writer is TypeScript using the service-role client
  (`supabaseAdmin()`), because RLS gives staff read access only.
- **On-hand** is the `inventory_balances` view: `sum(quantity_signed)` per
  `item_id`. An Item with no rows has no balance row; callers treat that as 0.
  **Nothing stops on-hand going negative.** No sell path checks stock before
  writing.
- **`reason`** is the only classifier:

  | reason | sign | written by |
  |---|---|---|
  | `sale` | − | every purchase channel and the manual sells |
  | `receive` | + | Receive stock, initial stock, restock of returned goods |
  | `assemble` | ± | converting a base filling into an altered filling (two rows): Stock in, and an Order's sale through `deduct_order_stock` |
  | `correction` | | allowed by the check constraint; nothing writes it |
  | `adjustment` | ± | brings on-hand to zero: stock left on a deleted Item that is added again (`addInventoryItem`), and the one-off write-off of the Neck support counts (migration `20261222130000`) |

- **`metadata`** is how writers find their own rows again (idempotency) and
  how analytics attributes a movement:

  | keys | writer |
  |---|---|
  | `order_id`, `customization_id`? | Variant lines of an Order (`deductInventoryForOrder`) |
  | `order_id`, `result_id`, `role`, `made_into_item_id`? | Result lines of an Order (`role` = composed / filling / preference / addon; `made_into_item_id` = the Neck support this pouch went into) |
  | `order_id`, `order_item_id`, `restock`, `stripe_refund_id`? | `restockOrderItem` |
  | `shopify_queue_id`, `shopify_order_id`, `shopify_line_item_id` (+ `template_*` or `replace_lines`) | the removed Shopify sales commit; old rows only |
  | `sale_id`, `sale_line` (+ `template_*`, `filling_template_*` on a build) | in-store Stock out `sellCart`; unique per sale × line × Item |
  | `converted_from_item_id` / `converted_to_item_id` | altered-filling conversion. With `made_when_used: true` it was made for the sale it was written with (ADR 0076): an Order's carries its `order_id`, one from `sellCart` its `sale_id`, one from `saveStockLines` nothing more |
  | `cleared_on_re_add` | stock left on a deleted Item, cleared when it is added again |
  | `reason` = `neck_supports_not_counted` | the Neck support write-off |
  | none | `saveStockLines` (part drawer Stock out, plain receive) |

### What can be built

- **`product_buildable`** (latest definition `0014_pillow_kinds.sql`): for each
  `pillow_products` row (size × tier), the smallest
  `floor(on_hand / quantity)` across its `bom_lines`.
- **`bolster_buildable`** (`0029_ecommerce_inventory_bridge.sql`): the same per
  length over `bolster_bom_lines`. The column is **`bolster_variant`**, not
  `variant`.
- Both cover **non-filling Items only**. Fillings live only in Filling
  Templates (ADR 0003), so filling stock never limits buildable counts,
  `variant_stock` or the Pre-order trigger.

### What the shop shows: `variant_stock`

Latest definition `20260630120000_variant_stock_bolster.sql`. For each Variant,
`stock_available` is the first that applies:

1. `999999` when `track_inventory = false`
2. `product_buildable.buildable` when the Variant has a `pillow_product_id`
3. `inventory_balances.on_hand` when it has an `item_id`
4. `bolster_buildable.buildable` for a bolster product, matched on `option1`
5. otherwise the Variant's own `stock_quantity`. This is the only stock that
   lives outside the ledger. It is edited in the product editor and
   decremented by shop deduction case 6.

The links in 2–4 are set by the **Sync from Inventory** projection
(`lib/ecommerce/inventory-sync.ts`, `lib/ecommerce/from-inventory.ts`).
Storefront products are a projection of inventory; see `CONTEXT.md`.

## What is not counted: the Neck support

A **Neck support** is made from a filling when a pillow is built, so it has no
stock of its own (ADR 0075, owner 2026-12-22).

- The Inventory page lists the four sizes with "Made from fillings, not counted"
  in place of a number. They can be renamed and given an image, and their cost is
  set in Costings. They have no Stock in, Stock out, Add or Push, and the
  Accessories total leaves them out. Telegram's `/stock` answers in the same words.
- The server refuses them in `receiveStock`, `saveStockLines`, `setThreshold`,
  `sellPart`, the `parts` of `sellCart`, and as opening stock in
  `addInventoryItem`. A save of several lines that includes one writes nothing.
- One in a pillow's or bolster's parts list does not limit what the Inventory page
  or the Telegram bolster count says can be built, and never marks Accessories low.
  **The views still count it**: `product_buildable` and `bolster_buildable` read
  every parts line, so one there would limit the shop, the configurator and the
  Telegram pillow count. So Configure does not offer one for a parts list, and
  saving a parts list or applying a warehouse template that holds one is refused.
  A line saved before 2026-12-22 stays until someone removes it.
- Stock out from a recipe takes the filling instead
  ([purchases-to-inventory.md](purchases-to-inventory.md)).
- The ledger rows from before stay, and so does each old on-hand sum until it is
  written off with one `adjustment` row per size
  (`20261222130000_neck_support_counts_written_off.sql`, applied by hand on the owner's word). Until then Costings still values them.

## Stock in

```mermaid
flowchart TD
  recv["Admin Panel → Inventory<br/>Receive stock"] --> rs["saveStockLines()"]
  add["Admin Panel → Inventory<br/>Add item with opening stock"] --> aii["addInventoryItem()"]
  aii --> isi["insertStockIn()"]
  isi --> sir["stockInRows()"]
  rs --> sir
  sir -->|"plain Item: +qty receive"| tx[(inventory_transactions)]
  sir -->|"altered filling: +alteration / −base, assemble"| tx
  ret["Admin Panel → Order detail<br/>Restock returned units"] --> rapi["POST /api/shop/orders/[id]/restock"]
  rapi --> roi["restockOrderItem()"] --> brt["buildRestockTransactions()"]
  brt -->|"+units × BOM qty, receive"| tx
  roi -->|"returned_quantity += units"| oi[(order_items)]
```

- **Receive stock** (`saveStockLines` → `stockInRows`, in
  `app/[lang]/settings/inventory/actions.ts` and
  `lib/inventory/alteration-stock.ts`) writes one `+qty` `receive` row per line.
  The part drawer sends all its Stock in and Stock out lines in one call. Every
  line is checked against the ledger's current counts before any is written,
  base fillings count before the conversions that use them, and all rows go in
  one insert, so a save is written whole or not at all. The page reloads its
  counts after a refusal too. `receiveStock` and `sellPart` are the same call for
  one Item; no page calls them.
- **Altered fillings** are made from a base filling (`alteration_of_item_id`),
  one base pouch per piece. Receiving one ahead of time is possible and never
  required (ADR 0076). It writes two `assemble` rows in one insert: `+qty` on the
  alteration and `−qty` on the base. `assertConvertible` refuses when the base
  has too little on hand. The read and the insert are not one transaction, and
  the code says so.
- **An altered filling is made when it is used** (ADR 0076). The rule is
  `drawOnBases` in `lib/inventory/alteration-stock.ts`: a use takes the altered
  filling's own count first, and the rest is made from the base.
  `loadAlterationBases` says which Items have a base.
  - **An Order's sale** keeps its `sale` row on the altered Item, and
    `deduct_order_stock` writes the missing part beside it as a conversion (`+k`
    altered, `−k` base, `assemble`, `made_when_used`). See
    [purchases-to-inventory.md](purchases-to-inventory.md), The claim.
  - **Checks before a sale** count the base: Save assignment, Accept, Request
    payment, the shop's pillow check and Staff order builds. `loadShelf` in
    `lib/inventory/build-stock.ts` reads the counts of the build's Items and of
    their bases, and `shelfShortages` says what is short. The base's own use and
    every filling made from it count as one number, and so do holds by other
    pillows in the same cart or Order. A refusal is on the base and names the
    altered fillings too. `lib/inventory/build-stock.check.ts` fails when a new
    reader of `inventory_balances` does not go this way.
  - **Stock out in Inventory** (`saveStockLines`, `sellCart`) runs the rule once
    over the whole save, after the save's own Stock in. The `sale` rows stay on
    the altered Items and the conversions go in the same insert, so two altered
    fillings share one base correctly. Nothing is refused: a base that is short
    goes below zero, as any Item can. The read and the insert are not one
    transaction, and they do not take the lock `deduct_order_stock` takes. An
    Order and a Stock out at the same moment can both count the last ready-made
    pouch, which leaves the altered count at −1 and the base one too high.
  - **The Inventory row** shows the altered filling's own count and "Made from
    {base} when used ({n} on hand)". A Stock out past its own count says, before
    saving, how many come from the base and what the base will have left
    (`stockOutDraws` in `lib/inventory/made-when-used.ts`). Telegram's stock
    answers use the same words.
  - A restock goes back on the altered filling's own count and never converts.
  - The conversion rows may carry `sale_id` but never `sale_line`. The unique
    index on in-store sales covers every row with a `sale_id`, not only `sale`
    rows, so with both keys they would clash with the sale row they belong to.
- **Opening stock** on a new or revived Item goes through the same
  `insertStockIn`, from `addInventoryItem`.
- **Restocking returned goods** is a deliberate Staff action on the Order
  detail page (`POST /api/shop/orders/[id]/restock`, permission `orders`):
  - `restockOrderItem` resolves Items through the Variant with the same
    `stockLinesForOrderItem` the sale used, writes `receive` rows and adds to
    `order_items.returned_quantity`.
  - A Result Order line has no Variant. Its restock reverses that Result's
    own `sale` rows (matched on `order_id` + `result_id`).
  - It refuses to return more units than were sold.
  - The ledger insert and the `returned_quantity` update are separate
    statements.
- **Nothing else adds stock.** Specifically:
  - Stripe refunds (`charge.refunded`, `refund.updated`), cancels and refund requests never
    restock.
  - RMA has no inventory code. An RMA refund settles through the same
    `charge.refunded` path.
  - Re-adjustments and other Services consume and return no stock.

## Stock out to the storefront and configurator

```mermaid
flowchart LR
  vs[variant_stock] --> shop["Shop: PDP quantity cap, cart cap (/api/shop/stock),<br/>checkout validation, merchant feed, JSON-LD"]
  pb[product_buildable] --> cfg["Configurator preview<br/>(/api/shop/customize, /api/mp-basic/recommend,<br/>/api/mp-config/assist/context)"]
  bb[bolster_buildable] --> cfg
  bal[inventory_balances] -->|"cover / case options"| cfg
  cfg --> pot["Pre-order trigger"]
  pot -->|"sticky at hold"| r["mp_config_responses.is_pre_order"]
  r --> rn["runPreOrderRestockNotices()<br/>daily, chained from the results-sla cron"]
```

- **Shop**: `attachStockAvailable` (`lib/ecommerce/products.ts`) adds
  `variant_stock` to every product read. The checkout validates stock but
  **reserves nothing**: stock moves only when payment lands.
- **Configurator / Pre-order** (ADR 0005): the Pre-order trigger
  (`lib/configurator/pre-order-trigger.ts`) is true when a required preference
  (cover/case) has on-hand ≤ 0 or the composed buildable is ≤ 0.
  - At hold, `loadPreOrderTriggerAtHold` recomputes it and stores sticky
    `is_pre_order` on the Result.
  - `runPreOrderRestockNotices` (`lib/configurator/pre-order-restock.ts`) emails
    `held`/`assigned` Pre-order Results once stock recovers. It claims each
    Result by setting `pre_order_restock_notified_at`.
- **Low stock**: the Inventory page's badge comes from
  `collectLowStockCategories` (`lib/inventory/part-category-low-stock.ts`). A
  part category is marked low when it limits builds to 30% or less of what the
  other parts allow. **Fillings have no low-stock mark today**, altered or
  plain, because parts lists hold no fillings: Configure strips them on save.
  If a parts list ever held an altered filling, the mark, the page's build
  counts and Telegram's bolster count would count its base (`buildableFrom` in
  `lib/inventory/made-when-used.ts`). The views `product_buildable` and
  `bolster_buildable` would not. `item_thresholds` and `setThreshold` exist, but
  nothing reads the table and nothing calls the action.
- **Costings KPIs**: on-hand value (at cost, potential MSRP revenue, margin) is
  read as-of-now from `inventory_balances` on the Costings page, not Analytics.
  Neck supports are left out: they are not separate stock (ADR 0075).
  Analytics → Stock & builds charts the ledger's movement over a period; its
  closing total matches `inventory_balances` ([analytics.md](analytics.md)).

## Known gaps

Found by reading the code, not by running it.

- **The Telegram bot is read-only.** `/stock` shows on-hand and buildable
  counts. Stock moves need a Staff session, so they happen in the Admin Panel.
- **`getAvailableBolsterComponents`** (`lib/shop/customization-inventory.ts`)
  queries a `bolster_products` table no migration creates. It has no caller.
