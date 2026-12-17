# 05 — Chat knowledge: one function that assembles what the AI may say

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 01, 02
**User stories:** 1
**Labels:** `enhancement`, `needs-triage`, `area:storefront`

## Goal

One server function returns the Chat knowledge as plain text, built only from the readers the
public site already uses, so the AI can never state a fact that is not published and no fact gets a
second copy. No model call in this slice.

## Scope

`lib/support/chat-knowledge.ts`:

```ts
buildChatKnowledge(deps?): Promise<{ text: string; sections: ChatKnowledgeSection[]; missing: string[] }>
```

Each section is read independently; a section whose read fails is left out and named in
`missing` (so the prompt can say "you do not have X today" and hand off), never filled with
defaults. Sections and their sources:

| Section | Source (reader) | Notes |
|---|---|---|
| About Mpillow | `MPILLOW_ABOUT`, `MPILLOW_FACTS` (`lib/ai/mpillow-facts.ts`) | Already used by every AI writer. |
| FAQ | `getFaqPageData(DEFAULT_LOCALE)` (`lib/faq/index.ts:102`), visible categories and items | The `/faq` page's own reader. It returns `[]` on error: treat an empty result as missing. Answers are markdown; strip with `stripMarkdownForSchema` (`lib/faq/index.ts:148`). |
| Product FAQs | `getPageFaq(surface)` (`lib/page-faq/index.ts:50`) for the fixed surfaces `home`, `mp-config`, `mbolster-config` | Product-specific sets (`product:<id>`) are left out in v1. |
| Shipping, warranty, no-refund policy | the new module below | |
| Service fees | `loadServiceFees` (`lib/pricing/service-prices.ts:54`, MSRP without `cost_price`) and `loadReadjustmentPolicy` (`:101`), formatted with `copyMoney` (`lib/pricing/service-copy.ts:18`) | Both throw on a failed read. Do **not** call `loadServiceCopyValues` (`service-copy.ts:57`): it returns default fees when the read fails, and `loadServicePrices` reads `cost_price`. Read-only imports; do not edit `lib/pricing/` (a money path). |
| Prices | the three "from" labels the home page shows: `getPillowXsFromPriceLabel("basic")`, `("premium")`, `getBolsterFromPriceLabel()` in `lib/landing-page-data.ts:41,84` (export them) | Pillow and Mbolster prices depend on the build; the AI quotes these "from" prices (Mpillow Basic XS, Mpillow Premium XS, Mbolster) and points to the configurator. They return `"—"` on any failure: treat `"—"` as missing for that line. They read `product_prices` MSRP, which Costings writes. Shop accessories are left out in v1. |
| Locations | `readBookingLocations()` (`lib/locations/index.ts:46`): name and address | |
| Team hours | `getAppointmentSettings().availability` rendered as lines ("Tue to Sat, 10am to 7pm") with the function from slice 02 | |
| How to reach us | `SUPPORT_WHATSAPP_DISPLAY` (`lib/contact`), the booking pages `/appointments` | |
| Do it yourself | The pages where a customer can act without the team: book a fitting, reschedule or cancel a fitting, start a Return, see an order, see points | Find each route in the code and take it from a route constant, not a typed string; leave out any action that has no customer page. Without these every "can I reschedule?" becomes a Handoff. |

Each section has a stable `id` (`about`, `faq`, `product-faq`, `policy`, `fees`, `prices`,
`locations`, `team-hours`, `reach-us`, `self-service`). `buildChatKnowledge` takes an optional list
of ids and returns only those, because each Expert is sent its own sections (slice 13).

**Common questions with no published answer** (PRD, "Common questions and where each is
answered"; Question 7). `lib/support/chat-knowledge-coverage.ts` lists the topics: delivery fees,
self-collection, overseas shipping, payment methods, instalments, promo codes, earning and
spending points, walk-ins, a fitting for a child, a fitting as a gift. For each, a match rule on
the FAQ text (a keyword set). `uncoveredTopics(knowledge)` returns the topics with no matching FAQ
entry, and the prompt lists them as "you have no information on these; hand off". The owner writes
the entries in the FAQ editor (HITL); nothing is invented here.

**The policy module.** `components/marketing/returns-warranty-page.tsx` holds the shipping
timelines ("3 to 5 business days", "an extra day" for customised Mpillows), the no-refund policy,
the alternatives per product and the warranty as JSX and a per-product table (`refundPolicy`,
`fillingsWarranty`, lines 35–72). Move those facts into `lib/policies/returns-warranty.ts` as data
(strings with the existing `{readjustmentFee}` / `{freeWindowDays}` placeholders), render the page
from it, and have the Chat knowledge read the same data through `interpolateServiceCopy`. The page
must read exactly as before.

**Size.** Log the knowledge's length; keep it under about 6,000 words. It becomes the cached
prefix in slice 06.

## Acceptance criteria

- [ ] `lib/support/__tests__/chat-knowledge.test.ts` with every reader stubbed: the text contains
      the FAQ question, the three "from" prices, the readjustment fee, each location name and the
      Team hours line it was given; a price getter returning `"—"` leaves that price out and
      the text contains no `—` price; a stubbed FAQ failure leaves the FAQ out and lists `"faq"` in
      `missing` while every other section is present; a failing service-price read leaves the fees
      out and the text contains no `$30` default (fails a version that uses
      `loadServiceCopyValues`).
- [ ] The text contains "do not offer refunds" (from the policy module), and contains none of the
      words `findClaims()` flags (`lib/claims.ts:51`) — run it in the test, so a FAQ answer that
      breaks the claims rules is caught here, not in a customer's chat.
- [ ] A render test of the returns-warranty page (or its section components) before and after the
      move produces the same text (snapshot the text content, taken before the change).
- [ ] `pnpm checks lib/claims.check.ts` still passes.
- [ ] `buildChatKnowledge({ sections: ["prices"] })` returns the prices and no FAQ text.
- [ ] `uncoveredTopics` with a knowledge text that has no word on instalments lists `instalments`;
      after a stubbed FAQ entry "Do you offer instalment plans?" is added it does not.
- [ ] `buildChatKnowledge()` also returns `links`: every internal path its text carries, each
      written in the text as `[words](/path)`; a section filter returns only that section's links.
- [ ] Every link in the "Do it yourself" section resolves to a route that exists (a test walks the
      route constants; fails a typed path that drifts).
- [ ] `preview` screenshot of `/shipping-refund-policies`, desktop and phone, to show the page is
      unchanged (sample data).

## Build notes

- `components/marketing/**` is under `.claude/rules/storefront-copy.md`: claim-safe wording; this
  slice moves copy, it does not rewrite it.
- `getFaqPageData` and `getPageFaq` call `ensure…Seeded()`, which may write seed rows on an empty
  database; that is existing behaviour, keep it.
- Nothing here reads a person's data.
