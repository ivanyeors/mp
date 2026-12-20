// Shop reviews on the three product pages (PRD-product-page-reviews).
//
// The storefront products the configurator's builds are reviewed under, with
// their real slugs and uuid ids (analytics.mjs's composed products use other
// slugs and non-uuid ids, which POST /api/shop/reviews refuses):
//  - Premium Mpillow: seven approved reviews, so the page shows the star
//    breakdown and "Show all 7 reviews"; Jamie's (the signed-in preview user)
//    is backed by MP-20495's M Premium line (sleepers-account.mjs, through
//    crm.mjs's customer_purchase_lines), so it says "Verified purchase · Size M"
//    and carries our reply. One pending and one rejected review must not show.
//  - Basic Mpillow: two approved, so no breakdown and no Show all.
//  - Mbolster: none approved (one pending), so its page says "No reviews yet".
// The home page's stories section shows the three newest with text.
// `--scenario account-home` leaves Jamie's reviews to account-home-reviews.mjs,
// so Jamie's Premium review steps aside there.
//
//   preview shoot /mpillow-premium /mpillow-basic /bolster / /account/orders/MP-20495
//
// Every name and word is made up.

import { isAccountHome } from "./account-home.mjs";

const JAMIE = "cust-preview-owner";
const JAMIE_ORDER = "00000000-0000-4000-8000-00000000b495";

const PRODUCTS = [
  { id: "00000000-0000-4000-8000-0000000000c1", slug: "mpillow-premium", type: "pillow", title: "Mpillow Premium" },
  { id: "00000000-0000-4000-8000-0000000000c2", slug: "mpillow-basic", type: "pillow", title: "Mpillow" },
  { id: "00000000-0000-4000-8000-0000000000c3", slug: "mbolster", type: "bolster", title: "Mbolster" },
];
const [PREMIUM, BASIC, BOLSTER] = PRODUCTS.map((p) => p.id);

export default function productPageReviews({ scenario, now }) {
  const ago = (days, hours = 0) => new Date(now.getTime() - (days * 24 + hours) * 3_600_000).toISOString();
  let n = 0;
  const review = (product, fields) => {
    n += 1;
    return {
      id: `00000000-0000-4000-8000-0000000c0${String(n).padStart(3, "0")}`,
      product_id: product,
      customer_id: null,
      order_id: null,
      title: null,
      body: null,
      status: "approved",
      store_reply: null,
      store_reply_at: null,
      store_reply_by_name: null,
      telegram_chat_id: null,
      telegram_message_id: null,
      ...fields,
      updated_at: fields.created_at,
    };
  };

  return {
    tables: {
      products: PRODUCTS.map((p) => ({
        id: p.id,
        slug: p.slug,
        product_type: p.type,
        status: "active",
        is_auto_generated: true,
        featured: false,
        category_id: null,
        tags: [p.type],
        content: { "en-US": { title: p.title, description: `${p.title}, sample copy for the preview.` } },
        created_at: ago(400),
        updated_at: ago(30),
      })),
      product_reviews: [
        ...(isAccountHome(scenario)
          ? []
          : [
              review(PREMIUM, {
                customer_id: JAMIE,
                order_id: JAMIE_ORDER,
                author_name: "Jamie L.",
                rating: 5,
                title: "The height is finally right",
                body: "The fitting took about half an hour. Mum and I each got one, and the side height matches our shoulders now. I sleep on my side most nights and it stays comfortable till morning.",
                created_at: ago(2),
                store_reply: "Thank you, Jamie! Glad the fitting worked for you and your mum. Come back any time if the height needs a tweak.",
                store_reply_at: ago(1, 18),
                store_reply_by_name: "Ivan",
              }),
            ]),
        review(PREMIUM, {
          author_name: "Priya S.",
          rating: 4,
          title: "Took a week to get used to",
          body: "Firmer than my old pillow at first. After a week it felt right, and the case washes easily.",
          created_at: ago(9),
        }),
        review(PREMIUM, {
          author_name: "Marcus T.",
          rating: 5,
          title: null,
          body: "Good support for back sleeping. The team explained every filling they put in.",
          created_at: ago(16),
        }),
        review(PREMIUM, { author_name: "Wei Ling C.", rating: 5, title: "Worth the trip to the store", body: null, created_at: ago(23) }),
        review(PREMIUM, {
          author_name: "Daniel K.",
          rating: 3,
          title: "Comfortable, a bit warm",
          body: "Fit is good. It runs a little warm for me in this weather.",
          created_at: ago(31),
        }),
        review(PREMIUM, {
          author_name: "Hui Min O.",
          rating: 4,
          title: "Nice fit",
          body: "Fits my neck and shoulders well. Delivery was quick.",
          created_at: ago(44),
        }),
        review(PREMIUM, {
          author_name: "Rahul P.",
          rating: 5,
          title: "Re-adjusted in ten minutes",
          body: "Went back after two weeks to lower it a little. Quick and friendly.",
          created_at: ago(60),
        }),
        review(PREMIUM, {
          author_name: "Chen W.",
          rating: 1,
          title: "Pending — must not show",
          body: "Waiting for a moderator.",
          status: "pending",
          created_at: ago(0, 5),
        }),
        review(PREMIUM, {
          author_name: "Spam Bot",
          rating: 1,
          title: "Rejected — must not show",
          body: "Buy followers here.",
          status: "rejected",
          created_at: ago(1),
        }),
        review(BASIC, {
          author_name: "Siti A.",
          rating: 5,
          title: "Great first custom pillow",
          body: "Measured my shoulder at home and picked size S. It fits well and I can wash everything.",
          created_at: ago(5),
        }),
        review(BASIC, {
          author_name: "Ken L.",
          rating: 4,
          title: "Good value",
          body: "Softer than I expected, which I like.",
          created_at: ago(20),
        }),
        review(BOLSTER, {
          author_name: "Alicia N.",
          rating: 5,
          title: "Pending — must not show",
          body: "Waiting for a moderator.",
          status: "pending",
          created_at: ago(3),
        }),
      ],
    },
  };
}
