# 03 — Marketing: home-page section and `/home-fitting` sub-page

## Parent

[PRD — Home visits](../home-visits-prd.md). Uses `loadHomeVisitOffer` (slice 01) and
`loadHomeVisitFee` / `{homeVisitFee}` (slice 02).

## What to build

### A. Home-page section, directly under *Pick your Mpillow*

A built-in Landing section, type `home_fitting`, slug `home-fitting`.

- Register it everywhere a built-in type is registered: `lib/types/landing-sections.ts`,
  `lib/landing-sections.ts` (seed layout, right after `pick_your_mpillow`),
  `lib/page-builder/validation.ts`, `components/sections/landing/landing-section.tsx`,
  `components/settings/page-builder/section-tree.tsx` and `section-editor.tsx` (editable:
  title, description, image, alt; per-locale like the other built-ins).
- Migration (sorts after the newest file): insert the row right after `pick_your_mpillow`,
  moving later sections down one, live and draft positions alike, exactly as
  `20261118120000_landing_explore_section.sql` does for Explore (same guards: nothing when the
  row exists, nothing when the table is empty or has no `pick_your_mpillow`).
- `components/sections/landing/home-fitting-section.tsx`: one card in the visual language of
  the Mbolster card (`product-card-section.tsx`): image on one side (placeholder
  `/DSC03705.webp`, image key `landing_home_fitting`, overridable from the page builder like
  the others), copy on the other. Mobile first: image on top, buttons full width and at least
  44px tall.
- Public rendering follows D1: when home visits are off the section renders nothing on the
  public page; in the page-builder preview it renders with a one-line note that it is hidden
  until home visits are turned on in Settings → Appointments.
- Buttons: **Learn more** opens the sub-page slide-in (a real link to `/home-fitting`, like
  the other Learn more links; `components/sections/landing/__tests__/learn-more-links.test.tsx`
  guards that pattern). **Book a home visit** links to
  `/appointments?type=customisation&visit=home`.

Copy (`home.homeFitting`, en-US; write natural zh-CN, not a word-for-word translation):

- badge: `New in Singapore`
- title: `Your Mpillow, customised at home`
- description: `Our team comes to you and fits your pillow on the bed you sleep on. It's the same fitting as our studio, with your own mattress under you.`
- points (icon, title, line):
  - `Fitted on your own mattress` — `A softer mattress lets your shoulder sink, and that changes the pillow height you need.`
  - `Up to four people in one visit` — `Fit your partner or your family together.`
  - `We bring everything` — `Measuring tools, fillings and covers come with us. Allow about {minutes} minutes.` (`{minutes}` = the one-person visit length from settings)
- fee line: fee above 0 → `Home visit fee {fee}, paid in person at your visit.`; fee 0 → `No call-out fee.`
- buttons: `Learn more`, `Book a home visit`
- image alt: `An Mpillow on a bed at home`

### B. Sub-page `/home-fitting` (slide-in and routed page)

A new slide-in page, key `home-fitting`, label "Home fitting", path `/home-fitting`,
`openedFrom: "Home fitting section → Learn more"`, built from existing section types only
(`lib/product-slide-sections/section-config.ts`; pick the implemented types that fit, do not
add a new section type unless none fits), so the page builder can edit it like the others
(ADR 0046). Add: `lib/slide-in-pages/pages.ts`, a config in
`lib/product-slide-sections/configs/home-fitting.ts`, messages `slides.homeFitting` (types,
en-US, zh-CN), the slide-in component (model it on the Mbolster one: scroll progress, sticky
bottom bar), the routed page `app/[lang]/home-fitting/page.tsx` through `LearnPage`
(`lib/seo/learn-pages.ts`: key, meta in both locales), `lib/routing/site-pages.ts`, the
sitemap and anything else the other learn pages are listed in (find them by searching for
`"ambassadors"` / `size-matters`).

- Sticky bar and page actions: primary **Book a home visit**
  (`/appointments?type=customisation&visit=home`), secondary **Book a studio visit** (the
  existing overlay / studio booking).
- D1: when home visits are off, the routed page is a 404 and is left out of the sitemap if the
  sitemap can know; the slide-in is only reachable from the hidden section.
- FAQ block at the end like the Mbolster slide-in, from a new Page FAQ surface
  `home-fitting` in `lib/page-faq/defaults.ts` (both locales), wired wherever surfaces are
  registered.
- Fees quote live values through the existing service copy mechanism
  (`ServiceCopyProvider`, `{measurementPremium}`, `{homeVisitFee}`, `{freeWindowDays}`), with
  the two variants for a fee of 0 and above 0.
- Marketing copy checks: add the new strings to the gate the other marketing copy goes
  through (`lib/i18n/assert-marketing-copy-safe.ts` and the `marketing-copy-slice-*.check.ts`
  pattern): no clinical claims, no "treats" / "cures".

Content, in order (en-US; zh-CN as above). Header: title `Mpillow home fitting`, description
`We come to you and customise your pillow on your own bed.`

1. **Hero** — label `Home fitting`, title `The fitting comes to you`.
   `Book a home visit and our team brings the studio to your bedroom: the measuring tools, the fillings and the covers. We measure you, build your Mpillow and adjust it while you lie on your own mattress, in the position you sleep in.`
   `It's the same consultative fitting you'd get at our Singapore studio. The difference is the bed.`
   Image: `/DSC03705.webp` (alt `An Mpillow on a bed at home`).
2. **How it works** — four steps:
   - `Book a time` — `Pick a date and time, give us your address and tell us how many people we're fitting.`
   - `We arrive with everything` — `Our team brings the measuring tools, every pillow size, the fillings and the covers. You only need to show us the bed.` Image: `/m-pillow-417804-final-WEB.webp`.
   - `Measured and fitted on your bed` — `We measure your shoulders, neck and head, then adjust the layers while you lie on your back and on your side, until it feels right.` Image: `/m-pillow-317409-final---H-WEB.webp`.
   - `Keep your pillow` — `When you're happy with the fit, you pay in person and the pillow stays with you.`
3. **Why your own bed matters** —
   `Your pillow and your mattress work as a pair. On a softer mattress your shoulder sinks further in, so you need a lower pillow than you would on a firm one.`
   `In the studio we fit you on our mattress and you fine-tune at home. With a home fitting we set the height on the mattress you sleep on every night.`
   Image: `/3way-side-sleep.jpg`.
4. **Who it suits** — four cards:
   - `Couples and families` — `We fit up to four people in one visit, each on their own side of the bed.`
   - `Anyone who finds travel hard` — `Older family members, new parents and anyone with limited mobility can be fitted without leaving home.`
   - `Full weeks` — `There's no trip to the studio. A visit takes about 90 minutes for one person.`
   - `Pillows that felt right in the shop` — `If a pillow has felt right in a shop and wrong at home, fit this one where you'll use it.`
5. **What we bring** — `Measuring tools`, `Every Mpillow size and filling`, `Covers and cases to choose from`, `A way to pay in person`. Image: `/fillings.webp`.
   **What to prepare** — `The bed you sleep on, made as usual`, `The pillow you use now, so we can compare`, `Everyone who's being fitted`, `An adult aged 18 or over at home`.
6. **Fees and where we visit** —
   `The measurement service costs {measurementPremium} for Premium, the same as in our studio.` + (`There's no call-out fee.` | `The home visit fee is {homeVisitFee}.`) + `Fees are paid in person at the visit. Nothing is charged when you book.`
   `We visit homes across Singapore. Enter your postal code when you book and we'll confirm that we cover your address.`
   `Home visits can be booked from two days ahead. You can change the date or time from your account until the day before.` (take "two days" from the lead-days setting if the section type can interpolate it; otherwise keep the sentence free of the number)
7. **FAQ** (`home-fitting` surface):
   - `How long does a home visit take?` — `About 90 minutes for one person, and around 30 minutes more for each extra person.`
   - `How much does it cost?` — the fee sentences from 6.
   - `Which areas do you cover?` — `Homes across Singapore. We check your postal code when you book.`
   - `Do I get my pillow on the day?` — `Yes. We build and adjust your Mpillow during the visit and it stays with you once you've paid.`
   - `Can you fit more than one person?` — `Yes, up to four people in one visit. For a bigger group, message us and we'll arrange it.`
   - `Can I change or cancel my visit?` — `You can change the date or time from Account → Bookings until the day before. On the day, please message us.`
   - `What if my pillow needs adjusting later?` — `You can change the layers yourself at home, or book a re-adjustment at our studio.`
   - `Who comes to my home?` — `A member of the Mpillow fitting team, the same people who fit customers in our studio.`

### C. Preview

Add what the preview tool needs so both surfaces can be screenshotted with home visits on
(`.claude/skills/preview`: a fixture/scenario with `appointments_home_visits_enabled` on, the
landing row, a non-zero and a zero fee case). Shoot the landing section and the sub-page at
390px and 1440px wide, both locales for the section.

## Acceptance criteria

- [ ] The section type is registered in every place listed; the page builder can select, edit, reorder and hide it
- [ ] Migration places the row right after `pick_your_mpillow`, shifts live and draft positions, and is a no-op in the three guarded cases (SQL test in the repo's convention if Explore's migration has one)
- [ ] Home visits off → section absent from the public home page, `/home-fitting` is a 404; on → both render (tests)
- [ ] Fee 0 → "No call-out fee." and no "$0" anywhere; fee above 0 → the amount (tests on the section and the fees block)
- [ ] Both buttons point where specified; the Learn more link passes the learn-more-links test pattern
- [ ] `slides.homeFitting` and `home.homeFitting` exist in en-US and zh-CN (typecheck), and pass the marketing copy gate
- [ ] Learn page meta in both locales; the page is in the site-pages list
- [ ] FAQ surface `home-fitting` renders in the slide-in and the routed page
- [ ] Preview screenshots at 390px and 1440px of the section and the sub-page, paths in the reply
- [ ] `pnpm typecheck`, `pnpm lint`, related tests and `pnpm checks` pass

## Blocked by

01, 02.
