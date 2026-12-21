# 03 — "Step into Explore" on the account home

**Issue:** not filed
**Type:** AFK
**Status:** built 2026-12-20
**Blocked by:** none
**Labels:** `enhancement`, `area:account`

## Goal

A signed-in Customer on `/account` sees a small "Step into Explore" card and can open the
Explore page from it. It is the landing page's Explore card in a small size, not a new design.

## What to build

- **One shared card.** Lift the inner `Link` card of
  `components/sections/landing/explore-section.tsx` into a shared component (for example
  `components/explore/explore-card.tsx`) with `size: "landing" | "small"`. `ExploreSection`
  renders it at `landing` and must look exactly as it does today (same classes, same image,
  same copy sources).
- **Small size** (design: `../design/05-gameplay-ux.md`, section 8): full-bleed image
  `/images/landing/explore-scenery.webp` (`object-cover object-[center_74%]`) under a gradient
  `from-[#1b1d45]/85 via-[#1b1d45]/40 to-transparent`, left to right; `min-h-28`,
  `rounded-2xl border`, `p-5 sm:p-6`; title `text-lg font-semibold text-white`; body
  `text-sm text-white/85 max-w-xs`; at the right, vertically centred, a
  `size-11 rounded-full bg-white text-[#1b1d45]` chip holding `ArrowRight` (`aria-hidden`). The
  whole card is one link to `/{lang}/explore` (`EXPLORE_PATH`, `localeSegment`). Hover image
  scale and the focus ring are the landing card's; `motion-reduce` keeps the image still.
- **Where.** In `components/account/home/account-home.tsx`, a new
  `<section data-tile="explore">` directly after the `#orders-visits` section and before
  `#settings`. On phones `max-lg:order-10`; settings moves to `max-lg:order-11`. No anchor chip
  in the top bar. It shows for every Customer, whatever the other tiles hold.
- **Copy.** Title "Step into Explore". Body "A quiet island by the sea. The sky there follows
  yours." Image `alt=""` (the title names the link). The copy says nothing of the sheep, stars
  or anything to play: Star catch is found by accident.
- The card links only. It reads no data and takes no props beyond the locale and size.

## Acceptance criteria

- [ ] `/account` shows the card after Orders & visits and above Settings, at desktop and phone
      width, and its link goes to `/{lang}/explore`. A test renders `AccountHome` and asserts
      the link, its `href` and its place in the document order.
- [ ] The landing page card is unchanged: a test (or the existing one, if any) asserts
      `ExploreSection` still renders the title, body, CTA label and the same `href`; a
      before/after `preview shoot` of the landing section shows no visible difference.
- [ ] `pnpm checks components/account/home/copy.check.ts` passes with the new card in place.
- [ ] `preview shoot /account` at desktop and phone width: read both screenshots; the card is
      legible over the image, the arrow chip is at least 44 px, nothing overlaps Settings.
- [ ] Lint clean; `eslint-suppressions.json` unchanged; no React effects.
