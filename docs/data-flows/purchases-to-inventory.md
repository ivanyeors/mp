# Purchases to inventory: how a sale takes stock out

Every path by which a purchase removes stock: the entry point, the function
chain, which Items it decides to deduct, and how it avoids deducting twice.
How stock is stored and added is in [inventory.md](inventory.md).

Terms follow `CONTEXT.md`. Verified by reading the code on 2026-10-27, not
against the live database. `./scripts/graphify explain
"inventory_transactions"` lists every writer with its current line.

## Every channel, one ledger

```mermaid
flowchart TD
  subgraph shop["Shop (Storefront products)"]
    co["POST /api/shop/checkout<br/>validate only, no reservation"] --> stripe["Stripe Checkout"]
    stripe --> wh["POST /api/stripe/webhook<br/>checkout.session.completed /<br/>async_payment_succeeded"]
    wh -->|"paid_at stamped first"| did["deductInventoryForOrder()"]
  end
  subgraph results["Customisation (Results)"]
    hold["POST /api/results/hold<br/>authorization hold, read-only"] --> assign["POST /api/results/[id]/assign<br/>Staff; shortage check"]
    assign --> accept["POST /api/results/[id]/accept<br/>claim → capture → Order"]
    accept --> dos["deductOrderStockOrFlag()<br/>3 attempts"]
    accept -.->|"interrupted after capture"| fin["POST /api/results/[id]/finish-order<br/>Staff; no capture"]
    fin --> dos
  end
  subgraph staffo["Staff orders (ADR 0048)"]
    so["POST /api/staff-orders<br/>Customer page or Orders → Create order<br/>pending, no stock read-out"] --> pl["/pay/[token] → POST /api/pay/[token]/checkout<br/>stock re-checked, Stripe Checkout"]
    pl --> wh
  end
  subgraph staff["Staff status changes"]
    mk["PATCH /api/shop/orders/[id]<br/>markOrderShipped()"] -->|"Order becomes sold"| dws["deductStockWhenSold()"]
    btn["POST /api/shop/orders/[id]/deduct-stock<br/>Order page → Deduct stock"] --> dst["deductOrderStock()"]
  end
  subgraph manual["In-store, Admin Panel → Inventory"]
    cart["sellCart() · saveStockLines()"]
  end
  dos --> dst
  dws --> dst
  dst --> did
  did -->|"sale rows"| tx[(inventory_transactions)]
  cart -->|"sale rows"| tx
```

| Channel | Entry point | Stock leaves when | Items come from | Double-deduction guard |
|---|---|---|---|---|
| Shop | `POST /api/stripe/webhook` | After the webhook stamps `paid_at` | The Variant: its Composed sellable's build, its Item, or its own `stock_quantity` | Claim `orders.inventory_deducted_at` |
| Result | `POST /api/results/[id]/accept`, or *Finish this Order* after an interrupted accept | After capture, once the Order exists | The build frozen on the Order line | Claim `orders.inventory_deducted_at` |
| Staff order | `POST /api/stripe/webhook`, as Shop | After the webhook stamps `paid_at` | As Shop: a Variant's Item or build, and for a pillow or bolster the recipe with the fillings, cover and case Staff chose (case 1 or 2); Service lines take nothing | Claim `orders.inventory_deducted_at` |
| Staff order, marked paid | `markStaffOrderPaid` (`POST /api/staff-orders`, `…/[id]/mark-paid`) | After it stamps `paid_at` | As Shop | The same claim |
| In-person customisation (ADR 0066) | As Staff order: the webhook or `markStaffOrderPaid` | After `paid_at` | The Result build frozen on the Order line (case 6) | Claim `orders.inventory_deducted_at` |
| Staff status change | `PATCH /api/shop/orders/[id]`, `markOrderShipped` | When the Order becomes sold | As Shop | Claim `orders.inventory_deducted_at` |
| In-store | Inventory page Stock out | Immediately | Warehouse + Filling Template, or parts | Unique `sale_id` × `sale_line` × Item |

Shopify sales take no stock and are not recorded here. This platform replaces
Shopify: the webhook that fed the Shopify order mirror is removed, and
Analytics tracks this site's sales only ([analytics.md](analytics.md)).

## The claim: one deduction per Order

`orders.inventory_deducted_at` is set by whichever call deducts the Order's
goods, and every other call sees it set and stops.

- **The claim and every stock write are one database transaction**,
  `deduct_order_stock` (`20261223130000_altered_filling_made_when_used.sql`):
  the claim, the `sale` rows, the conversions below, and the Variants that keep
  their own `stock_quantity`. An error
  anywhere undoes all of it, claim included, so a retry starts from zero. A
  second call for the same Order waits for the first, then takes nothing. If
  the answer is lost after the stock was saved, `deductInventoryForOrder` reads
  the claim back and carries on as deducted. If that read fails too, it throws,
  and a retry finds the claim and takes nothing.
  Only this function writes the column (`lib/ledger-writers.check.ts`).
- **An altered filling is made from its base in that same transaction** (ADR
  0076). Its `sale` row stays on the altered Item, for every piece sold. Its own
  count goes first; what is missing, `least(taken by this Order, own count below
  zero after the sale rows)`, is written as two `assemble` rows: `+k` on the
  altered Item, `−k` on its base, tagged `order_id` and `made_when_used`. So 3 of
  6D Fold with 2 on hand is a sale of 3 and a conversion of 1. Two Orders for
  the same altered filling queue on a lock, so only one takes the last ready-made
  pouch. The base may go below zero. `scripts/check-deduct-order-stock-sql.sh`
  proves it gives the same rows as `drawOnBases`.
- **`deductInventoryForOrder`** (`lib/ecommerce/inventory-deduction.ts`) works
  out the lines and calls it. Every path below goes through it, so calling it
  again is always safe.
- **`deductOrderStock(admin, orderId)`** (`lib/ecommerce/order-stock.ts`)
  reads the Order's lines and calls `deductInventoryForOrder`.
- An Order that already has `sale` rows tagged with its `order_id` is only
  claimed, never deducted again. Rows written before the claim existed count.
  Migration `20261028033625_stock_deduction_guards.sql` back-filled the claim
  on every such Order.
- **`deductOrderStockOrFlag`** tries `deductOrderStock` up to N times. If
  every attempt fails, it flags the Order `needs_attention` and writes a
  `stock_not_deducted` timeline event. It never throws, because the sale has
  already happened.
- The Stripe webhook and `markStaffOrderPaid` already hold the lines, and call
  `deductInventoryForOrder` directly.
- **Deduct stock** on the Order page (`POST /api/shop/orders/[id]/deduct-stock`,
  permission `orders`) runs `deductOrderStock` for a sold Order with no claim.
  It is the recovery path for every flagged Order.

## Shop: checkout → Stripe → webhook

1. **`POST /api/shop/checkout`** creates the Order (`status 'pending'`) and
   its `order_items`, then a Stripe Checkout Session carrying `order_id`.
   The shopper pays it on our page (`ui_mode: "elements"`: Apple Pay and
   Google Pay above the card and PayNow form) or, without a publishable key
   or Stripe.js, on Stripe's hosted page (ADR 0053). Either way it is the same
   Session, and everything below reads it the same way. Going back from the
   on-page step calls `POST /api/shop/checkout/release`, which expires the
   Session and cancels the Order at once, as `checkout.session.expired` would.
   The Apple Pay and Google Pay buttons beside the checkout button make the
   Order the same way, only after the shopper approves in the wallet's sheet,
   then pay its Session with that wallet's payment method if the Session
   totals what the sheet showed. If not, they charge nothing and open the
   on-page step. A declined payment releases the Order the same way.
   It validates stock without writing any:
   - Standard lines are checked against `variant_stock.stock_available`.
   - Customised lines are re-quoted from Costings by `quoteCustomization`.
     The quote's canonical `config_lines` / `filling_lines` replace the
     client's. `validateCustomizationConfig` checks `composedBuildLines`
     against `inventory_balances`. These are the same lines the sale deducts.
   - Pillow and bolster lines without a customisation are refused.
2. **`POST /api/stripe/webhook`** handles `checkout.session.completed` and
   `checkout.session.async_payment_succeeded`.
   - Result-hold sessions (a `result_id` with no `order_id`) branch away
     before any Order work.
   - A paid session with neither (a `buy.stripe.com` link made in the
     Stripe Dashboard, say) takes nothing: it is written to
     `stripe_webhook_failures` and sent to the Staff Telegram group, to
     refund or make the Order by hand; if neither lands it answers 500 so
     Stripe retries. Product payment links are retired (ADR 0048).
   - An `unpaid` session (a delayed method still settling) and a total
     mismatch both stop here and flag the Order. Nothing is deducted.
   - Otherwise it sets `status 'confirmed'` and `paid_at`, and **then**
     deducts.
3. **Guard**: the claim above. A failed deduction leaves stock and the claim
   as they were, so Stripe's retry deducts everything once.
4. **`deductInventoryForOrder`** (`lib/ecommerce/inventory-deduction.ts`)
   takes every goods line in one transaction, and throws on error. Service lines and Variants with `track_inventory = false` take
   nothing. Each Variant line resolves through `stockLinesForOrderItem`, which
   restock also uses:

   | Case | When | Deducts |
   |---|---|---|
   | 1 Customised bolster | `customization_id` + snapshot, bolster type | The length's build (below) under the snapshot's choices |
   | 2 Pillow | `pillow_product_id` | The size × tier's build, under the snapshot's choices when customised |
   | 3 Plain bolster | `option1` is a length | The length's build |
   | 4 Item-linked Variant (accessory, part) | `item_id` | That Item |
   | 5 Manual Variant | none of the above | **No ledger row.** Lowers `product_variants.stock_quantity` from what it is at that moment, floored at 0 |
   | 6 Result line | no Variant, a Result build snapshot | The snapshot's `build_lines`, with `result_id` and `role` |

   **A Composed sellable's build** (`composedBuildLines`) is the customer's
   chosen lines, laid over the defaults: the recipe (`bom_lines` or
   `bolster_bom_lines`) and the Default Filling Template's pack. A recipe
   carries no fillings (ADR 0003).
   - A chosen cover or case replaces the recipe's default of that role.
   - Chosen fillings replace the default fillings. A shop bolster offers no
     filling choice, so it always ships its length's default fillings.
   - A chosen Item replaces the recipe line for the same Item.
   - Zero-quantity lines are dropped. The ledger refuses a 0 row.
   - A Neck support in the Default Filling Template counts as *not chosen*: the
     template's filling is only a suggestion (ADR 0075).

   **A Neck support is not stock** (ADR 0075). `toStockLines`
   (`lib/spatial-fillings/core.ts`) turns every case's lines into stock lines:
   one pouch of the filling it is made of, in place of the Neck support. A Result
   row then also carries `made_into_item_id`. With no filling chosen it takes
   nothing, and the Order gets a `filling_not_chosen` timeline event. The
   shortage checks (assign, Accept, Request payment, Staff orders, the shop's
   customise and checkout) use the same lines, so the pouch is added to the loose
   ones of that filling.

   A Filling Template's pack (`loadFillingTemplatePack`) is its placements,
   one unit each, or its flat `bom_template_lines` when it has none.

   If the deduction throws, the Order is flagged `needs_attention` with an
   `oversold` timeline event, written once however many retries fail, and the
   webhook returns 500 so Stripe retries.

## Results: hold → assign → accept

ADR 0002: stock is validated at assign and Accept, and deducted only on
successful capture, never at hold.

0. **Draft mix** (`POST /api/results/[id]/filling-mix`, Staff, from Admin
   Panel → Results, optional). Before the customer submits, Staff may lay
   out the fillings on the Draft Result (status null) and save them into
   `result_filling_placements`, with `filling_fingerprint` /
   `filling_template_id` on the row. Nothing else moves: no status, price,
   hold or email, and no stock is read. Mpillow only: the Mbolster
   configurator creates no Draft Result.
1. **Hold** (`POST /api/results/hold`) places the Stripe authorization hold
   and inserts the Result as `held`. It replaces the Result's filling
   snapshot only when the configurator sends a Staff assist mix, so a mix
   saved on the draft survives a customer's submit. It reads stock only to set sticky
   `is_pre_order`. A discount code is checked here and its terms kept on the
   Result (`coupon_terms`); every later repricing takes them off the goods
   (ADR 0033). A partner's code typed on a customised premium pillow does
   the same with the partner's unused Commission Pool when Staff pass it to
   customers (`coupon_id` null), and the hold fixes the partner's commission
   on the Result (`partner_commission`, ADR 0034). Money only — a discount
   never changes what is built or deducted.
2. **Assign** (`POST /api/results/[id]/assign`, Staff, from Admin Panel →
   Results).
   - Checks shortages against `inventory_balances`. While the customer still
     has to finish, cover and case defaults are excluded from the check.
   - Moves the Result `held → assigned` and snapshots its fillings into
     `result_filling_placements` / `result_bolster_filling_placements`.
   - Finish and reconfigure re-run the same shortage check.
3. **Accept** (`POST /api/results/[id]/accept`, from the customer's Result
   page or the configurator) runs these steps:
   1. `loadAssignedBuild` builds the line list for the Result and any
      Paired-build companion. Any shortage → 409.
   2. **Claim**: conditional update `assigned → accepted` where
      `order_id is null`. This is the exactly-once guard; `releaseClaim`
      hands it back if a step fails before any money may have been taken.
      Money may have been taken once the capture succeeds, the intent is
      found already `succeeded`, a Balance payment is paid (Accept stamps
      its intent on the Result), or the capture throws and a second read of
      the intent shows `succeeded` or cannot be made (unknown is not
      unpaid). From then a failure keeps the claim:
      the Result stays `accepted` ("Accept interrupted", *To do*) and is never
      handed back to the customer, reminded or expired (PRD
      results-vs-orders slice 08).
   3. Capture the hold (`captureHold`), or settle a Balance payment.
   4. Insert the Order with `paid_at = now`, then **reserve** it: a
      conditional update puts its `order_id` on the Result where the Result
      is `accepted` and `order_id is null`. A request that loses the
      reservation deletes its own Order and stops, so Accept and *Finish this
      Order* never make two Orders. Steps 4 to 6 are `createResultOrder`
      (`lib/results/result-order.ts`), shared by both. Each build becomes one goods
      `order_items` row with `variant_id = null`, whose snapshot freezes the
      build's lines (`build_lines`). Service lines are `kind 'service'` and
      never deducted. A discount code goes on the Order as `coupon_id` /
      `discount_amount`, and the coupon's use is counted. An attributed Order
      holding a customised premium pillow gets one held `commissions` row for
      the hold's `partner_commission` (ADR 0034).
   5. **Deduct**: `deductOrderStockOrFlag(admin, order.id, 3)` writes one
      `sale` row per frozen build line, metadata `{order_id, result_id, role}`.
      It tries three times. If all fail, the Order is flagged and Staff use
      **Deduct stock**. The Accept still succeeds, because the money is captured.
   6. Mark each member Result `captured` with its `order_id`.

   **Accept interrupted.** A Result left `accepted` (no `order_id`, or with
   the reserved `order_id` but not `captured`) shows "Accept interrupted" or
   "Linked to an Order without capture" in *To do*. Staff with the Results
   permission press **Finish this Order** on the Result page
   (`POST /api/results/[id]/finish-order`). It waits until the Result has
   not moved for 5 minutes, since a live accept looks the same, then reads
   the hold (or, with no hold, the Balance payment) and never captures:
   - neither the hold nor the Balance payment `succeeded`: nothing was
     taken; the claim goes back to `assigned`;
   - the Balance payment is paid and the hold is still `requires_capture`:
     refused (`hold_not_captured`), the Result stays in *To do*. Finish
     never charges a card: Staff capture the hold in Stripe and press
     Finish again;
   - the Balance payment is paid and the hold is gone (`canceled` or any
     status other than `succeeded` or `requires_capture`): no Order can be
     made, so the members go back to `assigned` (conditional write) with
     `topup_paid_at` kept, so the job neither reminds nor expires them.
     Finish tells Staff the Balance amount we still hold: refund it in
     Stripe first, then cancel the Result. Cancel does not refund a
     Balance payment; it tries to release the hold, Stripe refuses an
     already-cancelled one, and Staff cancel anyway (the forced cancel).
     The audit line is `hold_gone_handed_back`. A Balance
     payment the Result records but Stripe does not show as paid is
     refused too (`balance_missing`);
   - an Order already carries the payment as `payment_reference`, with a
     line for each build: Finish completes it with `completeResultOrder`,
     the same steps `createResultOrder` runs after the lines, so a
     half-made Order is finished rather than only linked. If the Order
     has its "order created" timeline line, Accept ran every step up to
     stock, and Finish only links the Result, writes the Sleepers and
     books the label. Otherwise it runs each step again, each safe to
     repeat: the visit link (sets the same Order), payment rows (skipped
     when the row for that intent exists; also unique on
     `stripe_object_id`), commission (skipped when the Order has one;
     also unique per Order line), milestone progress (a ratchet), the
     referral email (one per partner and Order, `partner_emails`), stock
     (the `inventory_deducted_at` claim), Sleepers (an answered line is
     never overwritten) and the label (skipped when the Order has one).
     The discount code's use count is not repeated, since it cannot be
     told whether it was counted: the Order is flagged `needs_attention`
     and the timeline line names it;
   - otherwise `createResultOrder` makes the Order exactly as Accept does,
     from the amount Stripe took; it refuses if that differs from the
     build's total.
   Only the request that links the Result writes the timeline line, one,
   naming the Staff member. Accept sends the customer no order
   confirmation email, so neither does Finish.

   The `results-sla` job, before expiring an `assigned` Result at its
   hold's end, reads the hold. If it `succeeded`, the Result (and its
   Paired build member) moves to `accepted` instead: no release, no expiry
   or reminder email, listed as `paidAtHoldEnd` in the run summary. A
   Stripe read that fails leaves the Result as it is. Customers charged
   with no Order before this shipped are listed by
   `scripts/report-paid-results-without-order.ts` (read-only, run by the
   owner) and fixed by hand.

   **What gets deducted** is `assembleBuild` (`lib/build-assembly/index.ts`)
   over `loadAssignedBuild` (`lib/results/assigned-build.ts`):
   - the assigned Composed sellable's non-filling BOM (`bom_lines` for size ×
     tier, or `bolster_bom_lines` for the length), minus any role (cover/case)
     the customer chose;
   - the fillings: the Result's placement snapshot, flattened by
     `derivePackList` (one unit per placement), or the assigned Filling
     Template's lines for legacy Results;
   - Customer preference lines, at the BOM's quantity for that role;
   - Add-on lines, each at its quantity: `accessories` Items, and the spare
     covers, cases, protectors and fillings Staff add in the configurator.

## Staff orders (ADR 0048)

A **Staff order** is made on a Customer's page, or from **Orders** after
picking the Customer or adding a new one (**Create order**, permission
`orders`), and paid by the customer through its **Payment link**. It takes
stock exactly as a shop Order does, because it is settled the same way:

1. **`POST /api/staff-orders`** prices the draft with `quoteStaffOrder`
   (`lib/staff-orders/quote.ts`): Variants at `product_variants.price`,
   Services at `service_prices.msrp` (a Home visit fee of $0 is neither offered
   nor accepted), the delivery method, a discount code,
   tax. It checks stock per Variant against `variant_stock.stock_available`,
   as checkout does, and writes nothing to the ledger. `createStaffOrder`
   inserts the Order `pending`, its `order_items` (Service lines are
   `kind 'service'`), the courier quote and an `order_payment_links` row.
   - **A pillow or bolster** (ADR 0057) comes in the draft's `builds`, with a
     Filling Template and the placements Staff laid out
     (`lib/staff-orders/builds.ts`). It is priced at the Composed sellable's
     Costings MSRP plus each placed Ear Comfort Pad's MSRP, its placements are validated as a Result's are, and
     `buildShortage` checks `composedBuildLines` (the recipe's non-filling
     Items and the chosen fillings, times the quantity, across every build in
     the order, after its accessory lines' own Items) against
     `inventory_balances`. Staff also choose the cover and case (a bolster:
     the case) from what that size is offered (ADR 0058): `cover_item_id` and
     `case_item_id`, null for the recipe's. Another one is priced through
     `priceComposedBuild` and takes the recipe's place in that stock check.
     `createStaffOrder` writes a
     `customization_configs` row and puts the build on the line's snapshot
     (`source: "staff_order"`: `filling_lines` and `config_lines` (the cover
     and case) for stock, `filling_placements`
     for the workshop), so it deducts through case 1 or 2 below like a
     customised shop line. It has no `result_id` and makes no Results record.
     A pillow or bolster in `goods`, with no build, is refused.
2. **`POST /api/pay/[token]/checkout`** (the Pay button on `/pay/[token]`)
   checks stock again (Variants against `variant_stock`, builds with
   `savedBuildsShortage`) and opens a Stripe Checkout Session carrying
   `order_id` and `purpose: staff_order`, for the Order's stored total.
3. **`POST /api/stripe/webhook`** confirms it on `checkout.session.completed`
   through the shop branch above: `paid_at` first, then the claim and
   `deductInventoryForOrder`. A `staff_order` session that expires unpaid does
   not cancel the Order; the daily job (`expireStaffOrderLinks`) cancels it
   once the link itself has expired.
   While a link that was emailed (`last_sent_at` set; never a Pay in-store
   Order's) is unpaid and unexpired, the same daily job emails the
   *Payment link reminder* (`runPaymentLinkReminders`,
   `lib/payment-reminders/links.ts`) on the Payment reminder settings from
   when it was last sent or renewed, whichever is later, then once in its last 24 hours. It writes only the link's
   `payment_reminder_count`, `payment_reminder_last_at` and
   `last_day_reminder_at` (zeroed when a resend renews the link) and an
   `order_timeline` line: no status, stock or money.

4. **Marked paid** (ADR 0056), instead of step 2 and 3:
   `POST /api/staff-orders` with `paid`, or `POST /api/staff-orders/[id]/mark-paid`
   from the Order page, call `markStaffOrderPaid`
   (`lib/staff-orders/mark-paid.ts`). It expires an open Checkout, confirms the
   Order only if `paid_at` is still empty, writes the ledger `charge` (the
   Stripe payment Staff picked, or one marked `outside_stripe`), then claims
   `inventory_deducted_at` and calls `deductInventoryForOrder`, exactly as the
   webhook does. A failed deduction leaves the Order paid and flagged
   (`oversold`), to retry from the Order page. A link payment that lands on an
   Order already marked paid is flagged `paid_twice` and left off its ledger,
   for Staff to refund in Stripe; it deducts nothing.
5. **Free** (ADR 0072): an Order that comes to S$0.00 (every line 100% off,
   say) is settled by `POST /api/staff-orders` at once, through
   `markStaffOrderPaid` with `{ kind: "free" }`, instead of steps 2 to 4. It
   takes its stock as step 4 does, with `payment_method = 'free'` and **no**
   ledger row, so it is not a Sale. Its link opens no Checkout and is never
   emailed. **Cancel order** sets it `cancelled` with no refund, gives back
   its coupon use, recomputes the Customer's stats and cancels any label, as a
   full refund does; Staff restock what comes back.

`POST /api/shop/orders`, which wrote an Order already sold at prices from the
request body, was retired with this change.

### In-person customisation (ADR 0066)

A customisation on a **Staff** device takes no hold and no Accept.
**`POST /api/staff-orders/from-result`** (permission `orders`, body: the hold
route's payload plus `pay: "link" | "in_store"` and `fulfilment:
"self_collect" | "ship"`, Self-collect by default with the studio as
`collectLocationId`) does it in one request:

1. `submitResult(req, input, "in_person")` (`app/api/results/hold/submit.ts`,
   the hold route's own validation, pricing and snapshot code) saves the
   Result `held` with no card: `authorized_amount` and `payment_intent_id`
   null, Staff's fillings in `result_filling_placements`, cover, case,
   add-ons, contact and shipping on the row, and `customer_id` from the email
   typed. Self-collect saves the studio's Self-collect address with no
   shipping method and no shipping charge (tax still applies); Ship saves the
   address and option as the hold does.
2. `createOrderFromResult` (`lib/staff-orders/from-result.ts`) prices each
   build with `loadAssignedBuild` on the Result's suggested size, tier or
   length (never refusing a shortage), records `hand_over_on_payment` (Self-collect
   and the Result not saved as a Pre-order; the count is not read again here,
   owner 2026-12-17, though it set `is_pre_order` when the Result was saved:
   a chosen cover or case at zero or below, or a build the stock cannot make), and inserts a `pending` Order
   for the Result's Customer (its `customer_id`, else its typed email's),
   the build lines (`insertResultOrderItems`, shared with Accept), and an
   `order_payment_links` row, always: that row is what makes it a Staff order
   Mark as paid accepts, and it expires the Order after 7 days. Then it claims
   each Result `held → awaiting_payment` with `order_id`; a press that loses
   the claim deletes its own Order. Nothing is deducted or counted yet.
3. `pay: "link"` sends the Payment request and returns the link; `in_store`
   sends nothing and returns no link (the `order_payment_links` row still
   exists, unsent, so the Order page can email it later).

A press on a Result that already has its Order gets `409` with that Order's
`orderId` instead of a second Order. So does a press that loses to one made at
the same moment (either button), wherever it loses: the save of the Result
(the other press changed or inserted it first: `submitResult` answers `409`,
a primary-key conflict included), or the `held → awaiting_payment` claim.
While the Result is `held` with no Order yet, the loser re-reads it up to 8
times, 250 ms apart, for the winner's Order (`findWaitingOrder`,
`lib/staff-orders/waiting-order.ts`); if none appears it keeps its own error.
Once the Result is no longer a draft, every refusal also carries `resultId`,
so the configurator stops autosaving over a submitted Result.

Who calls it: the review step of `/mp-config` and `/mbolster-config`, for a
signed-in **Staff** member (permission `results`) on a new customisation that
is not an Assist link or a partner's (`paysAtTheCounter`,
`lib/configurator/counter-pay.ts`). Its one primary button, **Pay**, sends
`pay: "link"` with the fulfilment chosen on the step (Self-collect, the
default, with the studio; or Ship to an address with the shipping option) and
the fillings shown on the x-ray as `assistFilling`. Beside it, **Pay
in-store** sends `pay: "in_store"` with the same choice and takes the Staff
device to `/settings/orders/[id]`, where Mark as paid settles it. Either
button closes the step for that page. Pay then shows the link's
QR in a dialog that asks `GET /api/shop/orders/[id]` every few seconds and
turns to *Paid* from the Order's `paid_at`, worded from its
`hand_over_on_payment` and address. Guests, partners and Assist-link
customers on the same pages still call `POST /api/results/hold`.
The customer's `/pay/[token]` page, once paid, shows the order, that the
receipt and invoice were emailed, and a link to `/api/pay/[token]/invoice`.

Settled by the link (webhook) or Mark as paid, as any Staff order: ledger,
stock (the frozen build lines, `resultSaleRows`, taken even when short:
`on_hand` may go below zero), coupon count, Customer
stats, confirmation email, label. Both then call `settleResultOrder`
(`lib/staff-orders/result-settlement.ts`), which claims the Results
`awaiting_payment → captured` once and does what only Accept did: for an
Order with `hand_over_on_payment`, `delivered` with `delivered_at` = `paid_at`
and no label scheduled (a Pre-order Self-collect stays `confirmed` until Staff
set it delivered on the Order page, which stamps `delivered_at`), the partner's held commission at the Result's
`partner_commission` (the Order gets `partner_id` only now), the paid-order
visit, and the Sleepers. Cancelling or deleting the unpaid Order puts its
Results back to `held` with no `order_id` (database trigger
`reopen_results_of_unpaid_order`).

On the Order page, a manual status change cannot move an unpaid in-person
Order (one with a Result build line, `pending` or `payment_failed`) to
anything but `cancelled`, so stock is never taken without a payment, and a
cancelled one cannot be re-opened once its Result has moved on
(`lib/staff-orders/result-status-guard.ts`). If `settleResultOrder` fails in
the webhook, the Order is flagged `result_not_captured` and the rest of the
payment (Discount code count, `payment_confirmed`) still runs.

A Pre-order (short stock) in-person Order still takes its stock at payment
(owner, 2026-12-16), so the short items' `on_hand` goes below zero until the
restock arrives; nothing refuses it.

**A Dropped Result recorded as paid in store** (ADR 0069) runs the same two
steps from Results in one request: **`POST /api/results/[id]/paid-in-store`**
(permissions `results` and `orders`; body `studioId`, `paid` as Mark as paid
takes it, `sendReceipt`, and `total`, the price the popup showed),
`recordPaidInStore` (`lib/staff-orders/dropped-paid-in-store.ts`). For any
Dropped Result (owner, 2026-12-20) with no open or paid Order, no balance paid
online (`topup_paid_at`; the webhook also stamps a Balance payment that lands
after the Result ended, and records it as a failure to settle by hand), no open reorder of an ended build, a build that can be priced, not
Assist link or Partner-assisted, with an email or a Customer. A card hold it
names must read `canceled` in Stripe (read at quote and at record); the claim
takes `held`, `expired`, `cancelled` or `declined` only while that hold id is
unchanged, and clears it. The builds carried are those Results shows together:
a build that ended while its anchor did not is left out. A Stripe payment is checked against
`total` before anything is written, and `createOrderFromResult` refuses (409,
nothing made) when Costings now prices it at anything but `total`.
`createOrderFromResult` with `from: "dropped_result"` claims every build in
one update (status, `order_id`, `assigned_at`, and `payment_intent_id`
cleared; each still in one of the statuses the plan read, `held`, `expired`,
`cancelled` or `declined`, each still with no card or with exactly the hold
Stripe said was released, and each still with no balance paid online
(`topup_paid_at`), so a card hold attaching or a Balance payment landing at
the same moment wins or loses for the whole pair), then
fills in each build: its price, the Self-collect delivery at the studio, and
`authorized_amount` cleared, so a card step leaves no card request behind. An
undo gives back the status, the hold id (`payment_intent_id`), the delivery,
`archived_at` (in its own write, after the trigger has cleared it) and, where
the fill cleared it, the card-step amount, then deletes the Order. If a build
could not be put back, the Order is kept unpaid instead of deleted: the Result
stays `awaiting_payment` in *To do*, and cancelling that Order reopens it as
*Did not pay* (`held`, with no hold id). If the read that confirms the put-back
fails, the Order is also kept and Staff are told to open the Result before
taking payment on it. Then `markStaffOrderPaid` settles it at once:
a payment outside Stripe is dated at the Result's `created_at` (`paid_at`, the
ledger `occurred_at`, and `delivered_at` when handed over), a Stripe payment
by Stripe; `sendReceipt: false` sends neither email. Stock, coupon, Points and
`settleResultOrder` run as for any Mark as paid. An archived Result leaves the
archive when the claim changes its status (`unarchive_moved_result`). If marking it paid fails, the Order stays unpaid for Mark as paid
on its page. `GET` on the same route prices it without writing.

#### Points on the pay page (slice 06)

The in-person Order's `/pay/[token]` page may take points, by its own
Customer only, once `site_settings` `points_in_person_notice_at` (set on
Discounts, Points) is 30 days past (`inPersonPointsLive`,
`lib/points/settings.ts`; the database checks it again,
`in_person_points_from()`). `readPayPointsView` (`lib/staff-orders/points.ts`)
decides the prompt: *Sign in to use your points* only when the Order's
Customer could spend some (`pointsAllowance` on the build's price after the
Discount code, Service fee lines left out, or an unclaimed Migrated
customer), *these points belong to a different email* for another account,
the offer for the owner, and *Skip and pay* always.

- `POST /api/pay/[token]/points` (`applyPayLinkPoints`): checks the session
  Customer is the Order's (`mayUseAccountValue`), validates as the shop does
  (`validatePointsRequest`), expires the Order's open Checkout (refuses while
  one is completing), reprices (`repriceForPoints`: the discount, the tax by
  the same `computeTax`, the total), then `apply_order_points` (migration
  `20261216140000_in_person_points.sql`) under the Customer and Order locks
  writes the `spend` and `orders.points_spent`, `points_discount`,
  `discount_amount`, `tax_amount`, `total`, and clears `stripe_session_id`,
  only if the total and Checkout are what the request read. A second press
  answers `already` and writes nothing.
- `DELETE /api/pay/[token]/points` (`removePayLinkPoints`,
  `remove_order_points`): writes the `spend_release` and puts the figures
  back. The ledger keeps one spend and one release per Order, so points taken
  off can't go on that Order again.
- `openStaffOrderCheckout` reuses an open Checkout only when its amount is
  the Order's total, and claims a new one only if the total is still the one
  it priced. `markStaffOrderPaid` confirms only at the total it read, and
  refuses an Order whose points went back. The Staff device's Pay dialog
  reads the total from the polled Order.
- Points go back once the Order is cancelled: the cancel route, the status
  PATCH and `expireStaffOrderLinks` each close the open Checkout first
  (`closeOpenCheckout`, `lib/stripe/close-checkout.ts`; a completed one
  refuses the cancel), then call `releaseCancelledOrderPoints`.
  `expireStaffOrderLinks` reads only unpaid, uncancelled Orders with an
  expired link, sorted by expiry then Order, and pages past the ones it must
  skip (a payment still confirming) up to five pages, so neither fills its
  batch; an Order that left the list mid-run does not move the page. It
  cancels only if the link is still expired and the Order still has the
  Checkout it closed, re-read at write time.
- A Checkout that is `complete` still holds the Order while its money is paid
  or a delayed payment (PayNow, bank debit) is processing. It counts as closed
  (`checkoutState`, `lib/stripe/close-checkout.ts`) only once its own payment
  intent can no longer succeed (`requires_payment_method` or `canceled`), read
  from the session with the intent expanded. The Order's status is not the
  proof: `payment_failed` stays on the Order after an earlier failure, while a
  later Checkout may be processing. Once closed, the customer can open a new
  Checkout and pay, points can go on or off, Staff can mark it paid or cancel
  it, and expiry cancels it. A Checkout Stripe says does not exist for this key
  (`resource_missing`) counts as closed too; that assumes every deployment
  writing to this database uses the same Stripe account and mode. Cancelling
  writes only if the Order still has the Checkout it closed.
  `release_points` and the daily `release_stale_point_reservations` never
  release an Order with a Payment link before it is cancelled (a live link,
  a failed payment and a Checkout opened before expiry can all still pay
  the lower total). A cancelled Order whose points went back cannot be
  re-opened (`whyStatusChangeRefused`).
- Pay in-store has no prompt: Staff never see the pay page.

Statechart: `.claude/PRD-in-person-customisation-payment/statechart/points/`.

## Staff status changes

`deductStockWhenSold(admin, orderId, before, after)` deducts when an Order
moves from a status that is not sold to one that is (`confirmed`,
`processing`, `shipped`, `delivered`; `lib/ecommerce/sold-status.ts`). An
Order already sold before the change is not deducted again. It runs from:

- `PATCH /api/shop/orders/[id]`, the Order page's status change;
- `markOrderShipped` (Mark as shipped, and the courier's shipped event), when
  an Order nobody confirmed is shipped.

Both first ask `whyStatusChangeRefused`
(`lib/staff-orders/result-status-guard.ts`), so an unpaid in-person Order is
never moved to a sold status by hand.

A failure flags the Order, as above.

## In-store: Admin Panel → Inventory

The Inventory page's Stock out writes `sale` rows straight away, with no Order.
Analytics does not count these as a revenue channel.

| Stock out line | Server action | Deducts |
|---|---|---|
| Pillow or bolster: Warehouse Template + Filling Template | `sellCart` | The warehouse template's lines plus the Filling Template's pack (placements first). For each Neck support Staff pick its filling (`neckFillings`); without one the sale is refused. Summed to one row per Item |
| Part, or the custom pillow/bolster drawers | `sellCart` | Those Items. A Neck support is refused, and the whole Stock out with it |
| Part drawer, one or more Items | `saveStockLines` | Those Items. A Neck support is refused, and the whole save with it |

`sellCart` writes the whole Stock out in one insert, so it sells whole or not
at all. Each row carries `metadata.sale_id` (one id per Stock out, made in the
browser) and `sale_line`. A unique index on `sale_id` × `sale_line` × Item
refuses a resubmitted Stock out, and the action answers "already sold". The Sell
button is disabled while a sale runs.

## Purchases that take no stock

- **Services**: re-adjustment fees (a Staff order's service line since
  2026-12-15, ADR 0064; a fee Order paid online before then) and measurement fees are
  `kind 'service'` with no Variant.
- **Orders that never become sold**: `pending`, `cancelled`, `refunded`.
- **Shopify sales**: not recorded here; not counted anywhere.

## Known gaps

Found by reading the code, not by running it.

- **Manual-stock updates run after the ledger insert.** If one of several
  case 5 `stock_quantity` updates fails, the earlier ones stay applied and
  the retry applies them again.
- **A Composed sellable with no Default Filling Template deducts no
  fillings** for a shop line that chose none. Configure should set one for
  every card.
- **Result accept checks then inserts.** The shortage check and the ledger
  insert are not atomic. The claim CAS makes the Order exactly-once, but not
  the stock check.
- **Restock never puts back a Neck support** (ADR 0075). An Order sold before
  2026-12 took one from its own count; that count is written off, so its restock
  returns the other Items only.
- **Restock never undoes a conversion** (ADR 0076). An altered filling goes back
  on its own count, even when it was made from its base for that Order. It is
  already reshaped, and the next sale takes it first.
- **Restock of a shop line re-resolves its build today.** An Order sold
  before 2026-10-27 that deducted both the default and the chosen cover gets
  only the chosen one back.
