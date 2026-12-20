# 06 — Your reviews tile and the Google step

**Issue:** not filed
**Type:** AFK
**Status:** specified
**Blocked by:** 02, 03
**Labels:** `enhancement`, `area:storefront`

## Goal

The *Your reviews* tile of the mockups and `design/review-flow.html`: one row per product the
Customer bought, its review state, and the Google step for anyone who wrote a review.

## What to build

- **`yourReviews` slot** (`components/account/home/your-reviews.tsx`), from slice 02's
  `loadAccountReviews`:
  - One row per reviewed product bought (Premium Mpillow, Basic Mpillow, Mbolster), naming whose
    it is when slice 03's names say so ("Mum's Basic Mpillow"):
    - none or rejected: *Write a review* linking to the product page's `#write-review`, with
      "+100" when `points_review` > 0;
    - pending: "Waiting for our check · sent Wed 16 Dec", "+100 once checked";
    - approved: "Shows on the Basic Mpillow page", and "+100 earned" when it was paid.
  - The footer line: "Our team checks every review before it shows on the product page. Points
    land once it's checked, whatever the stars." (the points half only when `points_review` >
    0).
  - **The Google step**, for a Customer with any pending or approved review and no Google
    payment yet: "Share it on Google too", "+50" when `points_google_review` > 0, *Copy my
    review* (the review's text to the clipboard), *Open Google Maps* (the same Google review link
    the Review request uses; find it from `lib/aftercare/` and the `/r/review` redirect, never a
    placeholder) and *I've posted it* (`claimGoogleReview`). After the claim: "Thanks. Points
    land once our team finds it on Google." Small print: "+50 once our team finds it on Google,
    whatever the stars. One Google review per account." Shown alike whatever the stars.
  - Desktop: the list on the left, the Google card on the right for the most recent review.
    Phone: the Google card inside that review's row; every button 44 px, the three Google
    buttons full width.
- **Staff:** on the Customer page (Admin Panel), one line in the Google reviews area: "Says they
  posted a Google review on 19 Dec" when a claim exists and no review is linked.

## Acceptance criteria

- [ ] Test: a Customer with a pending Basic review and nothing else bought shows one row,
      waiting, and the Google card.
- [ ] Test: the Google card shows the same for a 1-star and a 5-star review.
- [ ] Test: with `points_google_review` = 0 the card shows no points; with `points_review` = 0
      no row shows points.
- [ ] Test: *I've posted it* calls the action once and shows the thanks line; a Customer already
      paid for Google sees no card.
- [ ] Test: the Staff line shows only with a claim and no link.
- [ ] Copy check passes.
- [ ] `preview shoot /account` desktop and phone; the tile compared with the mockups.
