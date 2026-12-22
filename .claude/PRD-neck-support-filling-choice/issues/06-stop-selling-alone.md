# Slice 06: A neck support is no longer sold on its own

Type: AFK
Parent: PRD `neck-support-filling-choice`, "No longer sold on its own"
User stories covered: 7
Owner review: **money** (shop checkout, hold, staff orders, product Variants)

## What to build

Decision 5: "Stop selling it alone. A neck support only comes inside a premium pillow. It leaves the shop and the extras list."

- `soldOnItsOwn(item)`, false for a neck support, using `isNeckSupportItem`. No Item ids in code.
- **Checkout** refuses its Variant with the PRD's message. It looks at `is_active` only today, so archiving the product would not stop a saved cart.
- **Coming back:** refuse in `setProductListed`, the product and Variant `PATCH` routes, `pushFamilyToProducts`, `publishAccessoryFamily` and `addSizesToProduct`, and leave it out of Add from Inventory. `archiveUnsellableItemProducts` treats it as unsellable, and `adoptManualProducts` skips it.
- **Staff Create order:** `options.ts` does not offer it, `quote.ts` refuses it.
- **Add-ons:** the add-ons route does not offer it to shoppers or Staff. Hold, finish and reconfigure refuse it in `addonLines`. Reorder drops it and reports the new price as it does today.
- **Pages:** `/shop/cervical-neck-support` redirects permanently to `/mpillow-premium`, keeping the language. The three Shopify redirects go straight there. The Learn more sheet keeps its content; its button becomes "See Premium Mpillow" (en and zh). Correct the copy that calls it an accessory to buy. `slideInPageForProduct`, the slide-in page's `path` and `scripts/seo/verify.mjs` stop pointing at the product.
- Amend ADR 0045, `CONTEXT.md` (**Neck support**) and `docs/data-flows/settings.md`.
- Not touched: the Items, their stored MSRP, past Orders and Results.

**Waits for open decision 1:** the self-service cart. If A, `POST /api/shop/customize?action=apply` and checkout refuse a pillow whose build would hold a neck support, with a link to `/mp-config`. If B, `composedDefaults` keeps the recipe's choice for a cart pillow (slice 05). If C, a new slice adds the step to the Order page. Build the rest without it.

## Files

`app/api/shop/checkout/route.ts`, `lib/ecommerce/{shop-listings,from-inventory,inventory-sync,inventory-families}.ts`, `app/api/shop/products/[id]/**`, `app/api/results/addons/route.ts`, `lib/results/{addons,reorder}.ts`, `app/api/results/hold/submit.ts`, `app/api/results/[id]/{finish,reconfigure}/route.ts`, `lib/staff-orders/{options,quote}.ts`, `proxy.ts`, `lib/shopify-redirects.ts`, `lib/slide-in-pages/pages.ts`, `components/slide-in-pages/cervical-neck-support.tsx`, `lib/i18n/messages/**`, `lib/seo/{llms-index,guides-content}.ts`, `lib/page-faq/defaults.ts`, `scripts/seo/verify.mjs`, fixtures `shop.mjs`, `storefront.mjs`, `staff-orders.mjs`

## Acceptance criteria

- [ ] Checkout with a neck-support Variant returns 400 and creates no Order, while the product is still active and the Variant still on (test). An Ear Comfort Pad in the same shape goes through.
- [ ] Each way back is refused: list, status `active`, Variant on, push, add from Inventory (one test each).
- [ ] "Sync from Inventory" archives an active neck-support product and leaves an archived one archived; an archived Ear Comfort Pad product still returns to draft (test).
- [ ] The add-ons route returns none for a shopper and for Staff, for XS, S, M, L and XL; the Ear Comfort Pad is still there (test).
- [ ] Hold, finish and reconfigure refuse it in `addonLines` (route tests). Reordering a Result that had one makes a Result without it, at the lower total (test).
- [ ] Create order does not offer it and refuses it (test).
- [ ] The same neck support **placed inside** a premium pillow still passes hold, assign and staff order (test).
- [ ] `/en-sg/shop/cervical-neck-support` and `/zh-sg/…` redirect once to Premium; each old Shopify address takes one hop (test).
- [ ] A past Order and a past Result holding one still show its name and price (test).
- [ ] Screenshots: the Learn more sheet's button, and the add-ons step.
- [ ] `reviewer` verdict recorded.

## Blocked by

- None. It uses no new column, so it can be built beside slices 01 and 02 and promoted first. It shares `hold/submit.ts`, `reconfigure` and `reorder.ts` with slice 02: whichever merges second rebases.
