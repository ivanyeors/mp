# Architecture decision records

One file per decision, numbered in the order the decisions were made. A new record takes the next
free number and adds its line here. A record that changes an earlier one says so, and the earlier
one is amended to point at it.

| ADR | Decision |
|---|---|
| [0001](0001-costings-single-price-source.md) | Costings is the single source of sell price; products are an inventory projection |
| [0002](0002-authorize-then-capture-customised-goods.md) | Authorize-then-capture for customised goods |
| [0003](0003-fillings-only-in-filling-templates.md) | Fillings live only in Filling Templates |
| [0004](0004-slide-config-asset-adoption.md) | Adopt product slide section media onto Media Assets |
| [0005](0005-pre-order-authorization-hold.md) | Pre-order on authorization hold when inventory cannot fulfill now |
| [0006](0006-analytics-db-channel-facts.md) | Analytics reads DB channel facts; Shopify Admin API is ingest-only |
| [0007](0007-first-party-journey-analytics.md) | First-party journey analytics: DB source of truth, Prospect-default transition graph |
| [0008](0008-spatial-filling-placements.md) | Spatial filling placements; pack list derived |
| [0009](0009-xray-filling-visuals.md) | X-ray filling visuals: clipped fluid SVG, legible piece count |
| [0010](0010-rules-engine-single-recommendation-authority.md) | Rules Engine is the single recommendation authority |
| [0011](0011-returns-rma-lifecycle.md) | Returns/RMA is an item-level request with an explicit lifecycle |
| [0012](0012-locations-unified-partner-model.md) | A Location is the partners table extended with a type, not a new table |
| [0013](0013-custom-multi-location-booking.md) | Booking is first-party with a Location picker, writing to Google Calendar via events.insert |
| [0014](0014-config-reference-photos.md) | Staff reference photos live in the media bucket but bypass the DAM, keyed by a shared session id |
| [0015](0015-partner-referral-attribution-commission.md) | Partner referrals: single-credit closer-wins attribution, delivery-aligned commission release, clinic-margin framing |
| [0016](0016-deferred-payment-for-assisted-builds.md) | Deferred payment for Results with no authorization hold |
| [0017](0017-assisted-finish-after-assignment.md) | The finish of an Assisted customisation comes after assignment |
| [0018](0018-filling-template-size-membership.md) | Filling Templates are scoped by size membership, not one size key |
| [0019](0019-physical-fit-model.md) | The x-ray has a physical fit model: measurements in millimetres, fit derived on read |
| [0020](0020-easyship-live-shipping-rates.md) | Shipping is priced live through Easyship, re-priced on the server, and labelled from the order |
| [0021](0021-easyship-settings-source-of-truth.md) | Easyship account configuration is owned by the platform and pushed, never pulled |
| [0022](0022-live-shipping-has-no-fallback.md) | A live shipping method with no courier quote is hidden, never charged a fallback |
| [0023](0023-rbac-roles-are-data-permissions-are-code.md) | Admin Panel RBAC: roles are data, permissions are code |
| [0024](0024-services-priced-in-costings.md) | Services are priced in Costings as non-inventory rows; a paid service is an Order line |
| [0025](0025-soft-cut-display-physics.md) | The cross-section draws a soft-body settle; the fit model still decides where everything goes |
| [0026](0026-paired-build-one-hold.md) | A Paired build is two Results under one Authorization hold, accepted together into one Order |
| [0027](0027-size-keyed-template-outputs-and-any-combine.md) | A Template output may hold one template per size, and a Combine may OR its branches |
| [0028](0028-customer-crm.md) | The Customer CRM reads the facts the platform already records, and sends no marketing |
| [0029](0029-shopify-customer-migration.md) | Shopify customers are imported as Customer rows, never as accounts, and claimed by signing in |
| [0030](0030-loyalty-points.md) | Points are a dollar offset kept in an append-only ledger, earned on what was kept and spent only on shop orders |
| [0031](0031-delivery-countries-are-the-methods-countries.md) | The store delivers to the countries its shipping methods list, checked against live courier coverage |
| [0032](0032-customisations-quote-live-shipping.md) | Customisations price shipping live, and the Result keeps the rate it was quoted |
| [0033](0033-one-checkout-code-and-discounts-on-results.md) | One checkout code field, and discount codes on customisations |
| [0034](0034-commission-pool-partner-share-customer-discount.md) | Partner commission follows the agreement's Schedule: a flat pool per qualifying order, the partner's share, and a customer discount Staff turn on |
| [0035](0035-google-reviews-through-places-until-business-profile.md) | Google reviews reach Telegram through the Places API until the Business Profile API is approved |
| [0036](0036-analytics-margin-over-costed-sales.md) | Analytics tracks this site's sales as Stripe took them, and margin is over costed sales |
| [0036](0036-campaign-email-is-typed-blocks.md) | A campaign's email is typed blocks, rendered by our own components and written in one shared editor |
| [0037](0037-partner-branch-locations.md) | A partner's other clinics are branch Location rows under its main row |
| [0038](0038-staff-refunds-full-items-or-amount.md) | Staff refund an Order in full, by its lines, or by an amount, and a charge correction needs no return |
| [0039](0039-marketing-consent-by-default.md) | Imported customers start subscribed, and the checkout box is ticked by default |
| [0040](0040-campaign-audiences-read-the-crm.md) | Campaign audiences read the CRM, and one claim rule decides who receives |
| [0041](0041-sign-up-is-the-customer-sign-in.md) | The sign-up is the Customer sign-in, and Staff sign in on their own tab |
| [0042](0042-google-form-fitting-records.md) | Google Form fittings are imported as Fitting records on the Customer, one person's visits on one Customer; the customer sees their own, without the photos |
| [0043](0043-method-delivery-time-and-label-courier.md) | A method's own delivery time is what shoppers see, and every label opens on the customer's courier |
| [0044](0044-labels-made-at-payment-shipped-at-pickup.md) | The label is made when the order is paid, and the order ships when the courier collects it |
| [0045](0045-inventory-reaches-the-shop-through-products.md) | An Item reaches the shop through Products: costed in Costings, pushed with a price check, then listed |
| [0046](0046-sub-pages-are-overrides-over-code-sections.md) | The landing page's sub pages are edited in the Page Builder as overrides over code-defined sections |
| [0047](0047-sizing-photos-screened-by-claude.md) | Sizing photos are screened by Claude Haiku before they are kept, and only passed photos reach Telegram |
| [0048](0048-staff-orders-paid-through-our-payment-link.md) | A Staff order is priced on the server and paid through our own payment link, which opens a fresh Stripe Checkout each time |
| [0049](0049-guest-email-on-the-first-question.md) | A guest gives their email on the configurator's first question, and their Draft Result is not saved without it |
| [0050](0050-continue-link-and-draft-reminders.md) | A guest's Draft reopens from a continue link, and a guest who stopped is reminded 1 day, 1 week and 1 month later |
| [0051](0051-every-customisation-email-is-a-customer.md) | Every email given in a customisation is a Customer, and Staff link or create one from a Result |
| [0052](0052-partner-application-carries-the-listing.md) | A Partner application carries the public listing, approval publishes it, and a pending applicant can withdraw |
| [0053](0053-shop-checkout-pays-on-our-page.md) | Shop checkout pays on our page, with Apple Pay and Google Pay beside the card form and beside the checkout button, from the same Checkout Session |
| [0054](0054-email-funnel-reads-what-is-set-up.md) | The Email funnel is a reading of what is set up, on the Lifecycle stages, and sends nothing: a step is an automatic email or a campaign kept sending |
| [0055](0055-view-and-edit-keys-per-page.md) | Every Admin Panel page has a View key and an Edit key, and a tab that is a different job gets its own; refunding is a separate key |
| [0056](0056-a-staff-order-can-be-marked-paid.md) | A Staff order can be marked paid, by a Stripe payment Staff pick or as paid outside Stripe; a Sale paid outside Stripe counts, and its refund is recorded by hand |
| [0057](0057-a-staff-order-can-carry-a-pillow-or-bolster-build.md) | A Staff order can carry a pillow or bolster, built with the fillings Staff choose from a Filling Template and adjust; priced from Costings, with no Result |
| [0058](0058-a-staff-order-build-takes-the-cover-and-case-staff-choose.md) | A Staff order's pillow or bolster takes the cover and case Staff choose (a bolster, its case), priced from Costings and used for stock |
| [0059](0059-sizing-photos-live-on-google-drive.md) | Sizing photos live on Google Drive, sorted into folders by the photo check; the database holds one only until it has moved |
| [0060](0060-landing-sections-carry-section-elements.md) | A Landing section can carry a list of typed Section elements (eyebrow, heading, text, bullet list, button) that Staff add, remove and reorder; old fixed fields read as elements |
| [0061](0061-search-data-from-primary-sources.md) | Search and AI visibility data comes from primary sources through official APIs (AI answer checks, Search Console, Bing, free Ahrefs DR), not the paid Ahrefs API; no scraping, no Gemini grounding storage |
| [0062](0062-google-ads-spend-and-conversions.md) | Google Ads spend is read daily from GA4 into our own table, and paid Orders with a Google click id (or the same person's click in the 90 days before) go back to Google Ads through the Data Manager API with a hashed email; Analytics counts its own Orders, never Google's conversion columns |
| [0063](0063-sizing-photos-on-the-result-page.md) | Staff see Sizing photos on the Result detail page, with when each was taken (EXIF, read on the device before it is shrunk) and uploaded; served through the server to `results` holders only, an unchecked photo blurred until shown |
| [0064](0064-readjustment-fee-paid-in-person.md) | The re-adjustment fee is paid in person at the visit, taken by Staff with a Staff order and not linked to the booking; no new booking is charged online, and bookings paid online before 2026-12-15 keep their refund |
| [0065](0065-sleepers.md) | A Sleeper is a name under a Customer that a pillow, bolster, Staff link or Fitting record is for; no Sleeper means the buyer; the configurator's Pillow for, asked of every signed-in Customer, ties a paid pillow to one and earns nothing; the Customer earns 10 points only on their first Save of *Who is this for?* on each order unit in their account |
| [0066](0066-in-person-customisation-paid-at-the-counter.md) | A customisation on a Staff device is paid in full at the counter, with no hold and no Accept: **Pay** (Payment link QR, customer pays on their own phone) or **Pay in-store** (the shop's printed QR, then Mark as paid) makes an unpaid Order carrying the Result; that Order's Customer may spend points on its pay page after sign-in, and every paid Order gets a PDF Invoice |
| [0067](0067-results-end-at-payment.md) | A Result's status ends at payment: Results groups by whose turn it is (To do, Waiting on customer, Done, Dropped, Archived), building, collection, shipping and delivery are the Order's and show on Orders only, and a Result that was not paid is kept as a Dropped Result that marketing can reach through its email |
| [0068](0068-ai-replies-in-the-website-chat.md) | An AI assistant answers the Website chat first, from the Chat knowledge only, through a Router, narrow Experts and a code Checker, with read-only lookups bound to the chat's own Customer; a Handoff moves the chat to the team once and for good, and from the first Team reply the AI is silent |
| [0069](0069-dropped-result-recorded-as-paid-in-store.md) | A Dropped Result with no live card hold can be recorded as paid in store |
| [0070](0070-points-for-care-sleep-visits-and-reviews.md) | Points for looking after a pillow (one wash day per account, a tick pays per pillow, nothing is ever missed), logging sleep (private), a visit Staff mark attended, a Shop review once Staff approve it and a Linked Google review, whatever the stars; each kind has one writer and pays once per activity key, and none moves the Milestone bonus |
| [0071](0071-star-catch-server-replayed-scoring.md) | Star catch, the hidden game on the Explore page: the server decides every score by replaying the tap list against the seed it drew, with an integer-only, versioned simulation; stardust is not Points and wins nothing; a bot playing perfectly in a real browser is bounded, not stopped; the hero text goes and "Enter Mpillow" moves to the header (amends ADR 0030 decision 23); no keyboard play in version 1 |
| [0072](0072-a-free-staff-order-skips-stripe.md) | A Staff order that comes to S$0.00 skips Stripe and its payment link: it is confirmed when it is made, with its stock taken and no charge in the ledger; a total above nothing and below SGD 0.50 is still refused |
| [0073](0073-a-completed-campaign-sends-no-more-and-its-results-freeze.md) | A started Email campaign can be completed, for good: the claim refuses every later send, Keep sending and the Holdout turn off, archiving a started one completes it, and its results are frozen once as Final results when the 30 days after its last email are over |
| [0074](0074-in-page-tabs-are-declared-once.md) | A page's in-page tabs are declared once in `lib/auth/page-tabs.ts`; a tab with a key is hidden, its `?tab=` lands on the first visible tab and its data is never loaded without the key; the Roles screen reads the same registry from slice 03a (amends ADR 0055) |
| [0075](0075-neck-support-made-of-a-filling.md) | A Neck support is made of a filling, chosen by whoever places it: one nullable `made_of_item_id` on a pillow Placement beside the `item_id` that says what the piece is, null = not chosen; the pack list counts by both (amends ADR 0008 and 0057). The filling is never part of a recipe's fingerprint. Decided, for later slices to build: Staff are asked on every customer's pillow, one pouch and its cost come from the chosen filling, and a Neck support is neither counted nor sold on its own |
| [0076](0076-altered-filling-made-from-its-base-when-used.md) | An Altered filling is made from its Base when it is used: its own count goes first and the rest is converted from the Base with the sale, one pouch per piece, so Stock in ahead of time is never required; the sale stays on the altered Item, a restock goes back on its own count, and short means short of the Base |
| [0077](0077-home-visits-are-customisation-appointments-without-a-location.md) | A Home visit is a Customisation appointment whose calendar event carries `mpVisit = "home"` and the customer's address, with no Location, no table and no new type; with its travel time it takes a set number of seats from the studio slots it overlaps, one at a time; the address lives only on the event, and any fee is paid in person (amends ADR 0013) |
| [0078](0078-the-home-visit-fee-is-paid-online-before-the-booking.md) | A Home visit fee above $0 is paid on Stripe Checkout before the visit is booked: booking makes a pending Order with one `home_visit` Service fee line and holds the time as a calendar event marked `mpPay = "awaiting"` with no guest; the paid webhook confirms the Order and turns the hold into the booking; an unpaid hold lapses with the payment page; no table, and the address stays only on the event (amends ADR 0077) |
| [0079](0079-public-pages-are-saved-and-dropped-by-table.md) | Public pages are saved and served ready-made; a write to a table a page read drops it, through the server Supabase client, and 60 seconds covers writes made outside the app |
| [0080](0080-staff-use-a-customers-points-on-a-staff-order.md) | Staff can use a customer's points on an order they make, by the shop checkout's rules, held by `reserve_points` as the order is made and given back if it is cancelled or its link expires (amends ADR 0030, 0048 and 0066) |
