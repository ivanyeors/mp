// The account home's Your reviews tile (PRD-account-home slice 06), on the
// sample account of account-home.mjs:
//
//   preview shoot --scenario account-home /account
//   preview shoot --scenario account-home /account --click "I've posted it"
//
//  - Jamie sent a review of Mum's Basic Mpillow (MP-10217) on the Wednesday
//    three days ago, 4 stars, still waiting for our check, so the Google card
//    sits beside it;
//  - the Premium Mpillow (Jamie's) and Dad's Mbolster are not reviewed yet
//    (product-page-reviews.mjs's review by Jamie steps aside in this scenario).
// The Google review link is crm.mjs's google_review_url; the amounts (+100,
// +50) are points.mjs's. Clicking "I've posted it" writes a claim, which the
// Customer page in the Admin Panel then shows (keep it with --keep-data):
//
//   preview shoot --scenario account-home --keep-data /settings/customers/cust-preview-owner
//
// Made-up words and dates.

import { isAccountHome } from "./account-home.mjs";

// account-home.mjs's Jamie and MP-10217, product-page-reviews.mjs's Basic Mpillow.
const JAMIE = "cust-preview-owner";
const OLD_ORDER = "00000000-0000-4000-8000-0000000a2170";
const BASIC = "00000000-0000-4000-8000-0000000000c2";

const DAY = 86_400_000;
const sgtDay = (t) => new Date(t + 8 * 3_600_000).toISOString().slice(0, 10);
const atSgt = (day, time) => new Date(`${day}T${time}:00+08:00`).toISOString();

export default function accountHomeReviews({ scenario, now }) {
  if (!isAccountHome(scenario)) return {};
  const sent = sgtDay(now.getTime() - 3 * DAY);
  return {
    tables: {
      product_reviews: [
        {
          id: "00000000-0000-4000-8000-0000000c6001",
          product_id: BASIC,
          customer_id: JAMIE,
          order_id: OLD_ORDER,
          author_name: "Jamie L.",
          rating: 4,
          title: null,
          body: "Mum sleeps on one side most nights, and four months on the height still feels right by morning. The studio tried a few mixes with us before we chose.",
          status: "pending",
          store_reply: null,
          store_reply_at: null,
          store_reply_by_name: null,
          telegram_chat_id: null,
          telegram_message_id: null,
          created_at: atSgt(sent, "21:10"),
          updated_at: atSgt(sent, "21:10"),
        },
      ],
    },
  };
}
