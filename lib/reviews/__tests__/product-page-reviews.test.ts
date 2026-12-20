import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { createFakeSupabase, type Row } from "@/lib/reviews/__tests__/fake-supabase";
import {
  loadHomeReviews,
  loadProductPageReviews,
  pickHomeReviews,
  REVIEWED_PRODUCTS,
  REVIEWED_PRODUCT_SLUGS,
  reviewedProductForLine,
  verifiedOrderIds,
} from "@/lib/reviews/product-page-reviews";
import { SLIDE_IN_PAGES } from "@/lib/slide-in-pages/pages";

const PREMIUM = "00000000-0000-4000-8000-0000000000a1";
const BASIC = "00000000-0000-4000-8000-0000000000a2";
const BOLSTER = "00000000-0000-4000-8000-0000000000a3";
const BUYER = "cust-buyer";
const STRANGER = "cust-stranger";
const BUYER_ORDER = "order-buyer";

const review = (id: string, fields: Row): Row => ({
  id,
  product_id: PREMIUM,
  customer_id: STRANGER,
  order_id: null,
  author_name: "Ada L.",
  title: null,
  body: null,
  status: "approved",
  store_reply: null,
  store_reply_at: null,
  store_reply_by_name: "Ivan",
  telegram_chat_id: -100,
  telegram_message_id: 7,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  ...fields,
});

function db(reviews: Row[], lines: Row[] = []) {
  return createFakeSupabase({
    products: [
      { id: PREMIUM, slug: "mpillow-premium" },
      { id: BASIC, slug: "mpillow-basic" },
      { id: BOLSTER, slug: "mbolster" },
      { id: "other", slug: "ear-comfort-pad" },
    ],
    product_reviews: reviews,
    customers: [{ id: BUYER, email: "buyer@example.test" }],
    customer_purchase_lines: lines,
  }) as unknown as SupabaseClient;
}

const premiumLine = (fields: Row = {}): Row => ({
  customer_id: BUYER,
  order_id: BUYER_ORDER,
  order_item_id: "item-1",
  paid_at: "2026-11-01T00:00:00Z",
  product_type: "pillow",
  tier: "premium",
  size: "M",
  ...fields,
});

describe("loadProductPageReviews", () => {
  const rows = [
    review("approved-5", { rating: 5, body: "Fits well.", created_at: "2026-12-05T00:00:00Z" }),
    review("approved-4", { rating: 4, created_at: "2026-12-04T00:00:00Z" }),
    review("approved-3", { rating: 3, created_at: "2026-12-03T00:00:00Z" }),
    review("approved-5b", { rating: 5, created_at: "2026-12-02T00:00:00Z" }),
    review("pending", { rating: 1, status: "pending", created_at: "2026-12-09T00:00:00Z" }),
    review("rejected", { rating: 1, status: "rejected", created_at: "2026-12-08T00:00:00Z" }),
    review("basic", { product_id: BASIC, rating: 1, created_at: "2026-12-07T00:00:00Z" }),
  ];

  it("returns approved reviews of that product only, newest first", async () => {
    const page = await loadProductPageReviews("mpillow-premium", db(rows));
    expect(page?.productId).toBe(PREMIUM);
    expect(page?.reviews.map((r) => r.id)).toEqual(["approved-5", "approved-4", "approved-3", "approved-5b"]);
  });

  it("averages and counts the approved ratings, with every star from 5 to 1", async () => {
    const page = await loadProductPageReviews("mpillow-premium", db(rows));
    expect(page?.count).toBe(4);
    expect(page?.average).toBe(4.25);
    expect(page?.distribution).toEqual([
      { stars: 5, count: 2 },
      { stars: 4, count: 1 },
      { stars: 3, count: 1 },
      { stars: 2, count: 0 },
      { stars: 1, count: 0 },
    ]);
  });

  it("never hands the page who wrote it, the order, an email or moderation fields", async () => {
    const withBuyer = [...rows, review("buyer", { customer_id: BUYER, order_id: BUYER_ORDER, rating: 5 })];
    const page = await loadProductPageReviews("mpillow-premium", db(withBuyer, [premiumLine()]));
    for (const r of page?.reviews ?? []) {
      expect(Object.keys(r).sort()).toEqual(
        ["author_name", "body", "created_at", "id", "rating", "size", "store_reply", "store_reply_at", "title", "verified"].sort(),
      );
    }
    expect(JSON.stringify(page)).not.toMatch(/buyer@example|cust-buyer|order-buyer|Ivan|telegram/);
  });

  it("marks a review verified, with its size, only when the writer's paid line of this product backs its order", async () => {
    const reviews = [
      review("verified", { customer_id: BUYER, order_id: BUYER_ORDER }),
      review("someone-elses-order", { customer_id: STRANGER, order_id: BUYER_ORDER }),
      review("no-order", { customer_id: BUYER }),
      review("other-tier", { customer_id: BUYER, order_id: "order-basic" }),
    ];
    const lines = [premiumLine(), premiumLine({ order_id: "order-basic", tier: "basic", size: "S" })];
    const page = await loadProductPageReviews("mpillow-premium", db(reviews, lines));
    const byId = Object.fromEntries((page?.reviews ?? []).map((r) => [r.id, r]));
    expect(byId.verified).toMatchObject({ verified: true, size: "M" });
    expect(byId["someone-elses-order"]).toMatchObject({ verified: false, size: null });
    expect(byId["no-order"]).toMatchObject({ verified: false, size: null });
    expect(byId["other-tier"]).toMatchObject({ verified: false, size: null });
  });

  it("says nothing exists when the storefront product is missing", async () => {
    const empty = createFakeSupabase({ products: [], product_reviews: [] }) as unknown as SupabaseClient;
    expect(await loadProductPageReviews("mbolster", empty)).toBeNull();
  });

  it("gives an empty summary for a product with no approved review", async () => {
    const page = await loadProductPageReviews("mbolster", db(rows));
    expect(page).toMatchObject({ productId: BOLSTER, count: 0, average: 0, reviews: [] });
  });
});

describe("the home page's reviews: a fixed rule", () => {
  const text = (id: string, product: string, created: string, fields: Row = {}): Row =>
    review(id, { product_id: product, body: `Review ${id}`, created_at: created, ...fields });

  it("takes the newest approved reviews with text, three at most, of any stars and any of the three products", async () => {
    const rows = [
      text("bolster-1-star", BOLSTER, "2026-12-10T00:00:00Z", { rating: 1 }),
      text("pending-newest", PREMIUM, "2026-12-12T00:00:00Z", { status: "pending" }),
      text("rejected-newer", BASIC, "2026-12-11T00:00:00Z", { status: "rejected" }),
      review("no-text", { product_id: PREMIUM, title: "Only a title", body: "  ", created_at: "2026-12-09T12:00:00Z" }),
      text("basic", BASIC, "2026-12-09T00:00:00Z", { rating: 3 }),
      text("premium", PREMIUM, "2026-12-08T00:00:00Z", { rating: 5 }),
      text("premium-older", PREMIUM, "2026-12-07T00:00:00Z"),
      text("not-ours", "other", "2026-12-13T00:00:00Z"),
    ];
    const picked = await loadHomeReviews(db(rows));
    expect(picked.map((r) => [r.id, r.slug, r.rating])).toEqual([
      ["bolster-1-star", "mbolster", 1],
      ["basic", "mpillow-basic", 3],
      ["premium", "mpillow-premium", 5],
    ]);
  });

  it("carries the verified line and nothing private", async () => {
    const rows = [text("buyer", PREMIUM, "2026-12-10T00:00:00Z", { customer_id: BUYER, order_id: BUYER_ORDER })];
    const [one] = await loadHomeReviews(db(rows, [premiumLine()]));
    expect(one).toMatchObject({ id: "buyer", slug: "mpillow-premium", verified: true, size: "M" });
    expect(one).not.toHaveProperty("order_id");
    expect(one).not.toHaveProperty("customer_id");
  });

  it("is a pure rule too: text only, newest first, three at most", () => {
    const rows = [
      { id: "a", body: "x", created_at: "2026-01-01" },
      { id: "b", body: null, created_at: "2026-01-05" },
      { id: "c", body: "x", created_at: "2026-01-04" },
      { id: "d", body: "x", created_at: "2026-01-03" },
      { id: "e", body: "x", created_at: "2026-01-02" },
    ];
    expect(pickHomeReviews(rows).map((r) => r.id)).toEqual(["c", "d", "e"]);
  });
});

describe("which purchase lines count", () => {
  it("names each product line once and points at its learn page", () => {
    for (const slug of REVIEWED_PRODUCT_SLUGS) {
      const p = REVIEWED_PRODUCTS[slug];
      expect(SLIDE_IN_PAGES[p.learnPage].path).toBe(p.path);
      expect(reviewedProductForLine({ product_type: p.productType, tier: p.tier })).toBe(slug);
    }
    expect(reviewedProductForLine({ product_type: "pillow", tier: null })).toBeNull();
    expect(reviewedProductForLine({ product_type: "accessory", tier: null })).toBeNull();
  });

  it("finds a buyer's orders of that product line, newest first", async () => {
    const lines = [
      premiumLine({ order_id: "older", paid_at: "2026-10-01T00:00:00Z" }),
      premiumLine({ order_id: "newer", paid_at: "2026-11-20T00:00:00Z" }),
      premiumLine({ order_id: "basic", tier: "basic" }),
      premiumLine({ order_id: "bolster", product_type: "bolster", tier: null }),
      premiumLine({ order_id: "theirs", customer_id: STRANGER }),
    ];
    expect(await verifiedOrderIds(db([], lines), BUYER, "mpillow-premium")).toEqual(["newer", "older"]);
    expect(await verifiedOrderIds(db([], lines), BUYER, "mbolster")).toEqual(["bolster"]);
    expect(await verifiedOrderIds(db([], lines), STRANGER, "mpillow-basic")).toEqual([]);
  });
});
