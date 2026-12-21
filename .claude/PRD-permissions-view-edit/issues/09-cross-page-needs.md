# Slice 09 — Cross-page needs: Review SLA, product pickers on Page FAQs and Discounts

Type: AFK
Parent: PRD `permissions-view-edit`
Triage: ready (owner decision 6: Review SLA moves to Results)
Status: done 2026-12-21 (reviewer: done after round 2; Funnel link and label fixed, ADR 0050 note, data-flows Results row)
User stories covered: 8
Owner review: code. The Discounts editor is under `app/*/settings/discounts/**`, a money path, so the `reviewer` subagent checks that part.

## What to build

1. **Review SLA.** Today the section sits on General (`api-configs`) but reads and saves through `/api/results/sla-settings`, which requires `results`. A Manager without `api-configs` can't reach it; a role with `api-configs` but not `results` sees the form and gets 403.
   - Owner decision 6: move `components/settings/review-sla-section.tsx` from General to the Results page, server-read like the rest of Results and guarded by `results` (its saves by `results-edit` once slice 07 lands).
   - General no longer renders it.
2. **Product pickers.** Page FAQs (`components/settings/page-faqs-panel.tsx:113`) and the Discount editor (`discounts/[id]/discount-editor-client.tsx:333`) fetch `/api/shop/products`, which requires `products`. Without it, the picker shows an empty list and no error.
   - Each server page (`faq/page.tsx`, `discounts/[id]/page.tsx`) reads the minimal product list (id, title, status) under its own guard and passes it as a prop.
   - The client fetches go. No new API.
3. **Audit the rest.** For each cross-page need listed in the PRD research (Customers › Create order needs `orders`, Results › Link customer needs `customers-edit`, Appointments › service fees, the image picker…), decide one of:
   - **intended**: the action belongs to the other page, so its button hides without that key;
   - **fix**: same as the pickers.
   Write the list into this issue as it is worked.

## Cross-page audit (worked 2026-12-21)

Found by listing every `fetch("/api/…")` under each Admin Panel page and the components it mounts, matching it to the route's guard, and reading each server page's `hasPermission` calls. "In place" means the code already does what the decision says.

| Page › need | Needs | Decision | State |
|---|---|---|---|
| General › Review SLA | `results` | **fix**: moved to Results (decision 6) | Done here |
| FAQ › Page FAQs product picker | `products` | **fix**: server prop | Done here |
| Discounts › editor product picker | `products` | **fix**: server prop | Done here. The page already read the list on the server, but the editor fetched `/api/shop/products` again whenever the server's read of the discount failed, and the read sent full product rows (prices, variants, images, stock). It now sends id, slug, title and status, always as a prop. |
| Discounts › editor category picker | none (`GET /api/shop/categories` is unguarded) | **fix**: server prop | Done here, with the products |
| Customers › Settings › Telegram updates › "Change it under Review SLA on …" | `results` | **intended** | Link now points at Results instead of General. It still shows without `results`; hide it with Customers' read-only work (slice 07). |
| Campaigns › Funnel › "Finish your pillow" step and its results row | `results` | **fix**: link to Results | Done here: `FUNNEL_PATHS.draftReminders` (`lib/email-funnel/programme.ts`) pointed at General, where the switch no longer is, and was gated on `api-configs`; it now opens Results and is gated on `results` (`lib/email-funnel/__tests__/model.test.ts`). The preview's action read "Settings (General)" and now reads "Settings (Results → Review SLA)" (`funnel/__tests__/funnel-client.test.tsx`). The section has no anchor, so it opens the page. |
| Customers › Create order (dialog, quote, payments) | `orders` | **intended** | In place: `canCreateOrder`. Moves to `orders-edit` in slice 07. |
| Customers › Results card, Results link, Bookings | `results`, `results` + `customers-edit`, `appointments` | **intended** | In place: read only with the key (`readContactFacts`, `canLinkResults`). |
| Results › Link / unlink customer, customer search, sleeper names | `customers-edit`, `customers`, `customer-fittings` | **intended** | In place: `canLinkCustomers`, `canNamePillows`. |
| Results › Record paid in store, matching Stripe payments | `orders` | **intended** | In place: `canMarkPaid` (says why when off). |
| Results › Staff list (Measured by) | `results` or `users` | **fix** | In place: `/api/staff` takes either key; login emails only with `users`. |
| Orders › New order: find a customer / create one | `customers` / `customers-edit` | **intended** | In place: `canCreateOrder`, `canCreateCustomer`. |
| Orders › Sizing photos on an Order | `results` | **intended** | In place: `canSeePhotos`. Cost on Orders is slice 10. |
| Results ↔ Orders: reading a Result from an Order | `results` or `orders` | **fix** | In place: `/api/mp-config/responses` and `lib/results/access.ts` take either key. |
| Campaigns › Save an audience as a segment; Funnel arrange | `customers-edit` | **intended** | In place: `canCreateSegments`, `canArrange`. |
| Appointments › Re-adjustment fee line | `costings` or `appointments` | **fix** | In place: `/api/settings/service-fees` GET takes either key. |
| Appointments › "Edit in Costings → Service fees" link | `costings` | **intended** | Link shows without `costings` (lands on the denied page). Hide it with Appointments' read-only work (slice 04). |
| Inventory › Push to Products / Add sizes | `products` | **intended** | Button shows to every Inventory holder and the route answers 403 without `products`. Hide it in slice 06 (the page is a client page today, so it needs a server flag). |
| Inventory ↔ Products sync | `products` or `inventory` | **fix** | In place: `/api/shop/products/sync-inventory` takes either key. |
| Products › Categories tab | `categories` | **intended** | Tab row (decision 4). |
| Products, Page Builder, Blogs, Partners, Campaigns › image picker | `media` | **intended** | In place: those pages `require` Media in the catalog. |
| Sidebar counts (Results, Customers follow-ups, Orders) | each page's key | **intended** | In place: each count is read only with its key. |
| Inventory › item and family image; Configure › Product Visualize image | `media` | **owner, 2026-12-21: Inventory and Configure require Media** | Built in slice 01/02, not here. Both mount the image picker, whose library and upload need `media`, but neither page requires Media in the catalog, so a role with Inventory or Configure and not Media sees an empty library. They will require Media, as Products and Page Builder do (which gives Media to live roles holding them, a migration). |
| Configurator staff assist › Save as Filling Template | `inventory` today | **owner, 2026-12-21: `configure-edit`** | Built in slice 06, not here. Shown to every Staff member with `results`; saving goes through `POST /api/mp-config/assist`, which needs `inventory`, while Filling Templates are managed on Configure. Saving will need `configure-edit`, and the button hides without it. |

Not fixed here, on purpose: the "intended" rows whose button still shows belong to the page slices (04, 06, 07), which already pass `canEdit` from each server page; the two rows the owner answered on 2026-12-21 are built in slices 01/02 and 06.

Other places that named General for Review SLA: no other link in code. ADR 0050 now carries a dated note that the switch moved to Results. Older PRD files (`PRD-locations-booking` 06 and 09, `PRD-guest-email-first/issues/README.md`, `PRD-customer-crm` 14) are left as written, as history. `graphify-out/DATA_LAYER.md` still lists the settings read in `sla-settings/route.ts`; it is regenerated only by `./scripts/graphify update`, which no check runs.

## Acceptance criteria

- [x] Test: Page FAQs renders its product picker with products for a role holding `faq` but not `products` (props, no fetch). `app/[lang]/settings/faq/__tests__/product-picker-without-products.test.tsx` (real guard, fake database; `/api/shop/products` is answered by the real route, which refuses this role).
- [x] Test: the Discount editor does the same for `discounts` without `products`. `app/[lang]/settings/discounts/__tests__/product-picker-without-products.test.tsx` (new discount, a discount whose server read failed, and a failed product read).
- [x] Review SLA is on the Results page. A role with `results` and not `api-configs` can open and save it (`app/[lang]/settings/results/__tests__/review-sla-on-results.test.tsx`, through the real `PUT /api/results/sla-settings`). General no longer contains it (`app/[lang]/settings/general/__tests__/general-page.test.tsx`, a render of the General page).
- [x] Shown failing on the old code (the picker tests get an empty list and a 403 from the fetch; General renders "Review SLA").
- [x] Preview screenshots of Page FAQs and the Discount editor as a role without `products` (fixture user `promo@preview.local`, `.claude/skills/preview/fixtures/promotions-role.mjs`).

## Blocked by

None.
