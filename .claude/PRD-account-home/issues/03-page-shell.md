# 03 — The page without the sidebar, on the data we have, and the copy check

**Issue:** not filed
**Type:** AFK
**Status:** specified
**Blocked by:** 01
**Labels:** `enhancement`, `area:storefront`

## Goal

`/account` becomes the Bento home of `design/final-desktop.html` and `design/final-phone.html`,
showing everything that already has data. The tiles that need slice 02's data are left as
named, empty slots that render nothing.

## What to build

- **No sidebar on `/account` only** (`components/account/account-sidebar-nav.tsx`,
  `BARE_ROUTES`, or a route group): the server page already redirects a signed-out visitor; keep
  that. Results, Orders, Bookings, Addresses keep their sidebar.
- **Top bar** (sticky): "Mpillow · Your account", anchor chips (Today, Earn, Care, Pillows,
  Orders & visits, Settings) linking to section ids, the points total pill, an avatar menu
  (Results, Orders, Bookings, Addresses, Sign out) and an X back to the shop. Phone: the chips
  scroll sideways.
- **Hero:** greeting with the Customer's first name, and the slot `upNext` (slice 08).
- **Your pillows:** one card per person (`loadOwnPillows`), x-ray (`PillowXray`), a person
  switcher, size and tier, arrival date, and what each card shows in the mockup. A bolster is
  never drawn; its card shows the 10-year fillings warranty. Keep *Who is this for?* reachable
  (`UnnamedUnitsNote`).
- **Points tile:** total, usable and not usable yet (`pointsCardFigures`), milestone bar,
  claim bonus card where it shows today. Slot `pointsMonthLine` (slice 08). The top bar pill
  shows the same total.
- **Slots** under the Points tile and in the Earn and Care sections: `sleepLog` (05),
  `pillowYear` (08), `careCalendar` (04), `yourReviews` (06). Each renders nothing until its
  slice fills it.
- **Orders & visits row:** Next visit (`listMyBookings`, the first upcoming) with "+50 when you
  attend" when `points_visit` > 0 and it is a re-adjustment booking; Complimentary
  re-adjustment (`evaluateReadjustment`: "1 complimentary visit until 19 Jan", or nothing);
  Latest order (`getCustomerOrders`); Warranty (10-year fillings warranty from the arrival date).
- **Fit card** (`listOwnFittings`, four measurements, person switcher) and **Your
  customisations** (`loadAccountResults`, newest first, "All results").
- **Settings row:** sign-in (`AccountSecurity`), aftercare messages (`AftercarePreferences`),
  marketing email (`MarketingEmailPreference`), names (*Who your pillows are for*: link to where
  names are managed today), and a slot `washDay` (slice 04). Sign out.
- **Phone order** as `design/final-phone.html`; every touch target at least 44 px.
- **Each tile reads its own data**, in parallel, and hides itself if its read fails.
- **Copy check** `components/account/home/copy.check.ts`: parses every `.tsx`/`.ts` under
  `components/account/home/` and `app/[lang]/account/page.tsx` with the TypeScript compiler API,
  collects JSX text and string literals, and fails on any word in the PRD's *Copy rules* (whole
  words, any case). It must fail on a planted "Your status" and pass on "re-adjustment".
- **Preview fixture** `.claude/skills/preview/fixtures/account-home.mjs`: the PRD's sample
  account for the signed-in preview Customer: their Premium Mpillow M (arrived four weeks ago,
  a Friday), Mum's Basic Mpillow S (four months ago), Jamie's Mbolster, the names, an upcoming
  re-adjustment booking, two orders, a fitting, two Results and some ledger rows. Dates relative
  to `now`.

## Acceptance criteria

- [ ] Test: `/account` renders no sidebar; `/account/orders` still does.
- [ ] Test: a tile whose read throws is absent and the rest render.
- [ ] Test: "+50 when you attend" shows only for a re-adjustment booking and only when
      `points_visit` > 0.
- [ ] Test: the bolster card has no drawing and shows the warranty.
- [ ] `pnpm checks components/account/home/copy.check.ts` passes, and fails with a planted word
      (show both runs, then remove the plant).
- [ ] `preview shoot /account` desktop and phone, compared against `design/final-desktop.html`
      and `design/final-phone.html`; differences listed.
