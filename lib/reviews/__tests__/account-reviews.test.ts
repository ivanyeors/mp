import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

import { loadAccountReviews, saveGoogleReviewClaim } from "../account-reviews";
import { verifiedOrderIds } from "../product-page-reviews";

const ME = "c-1";
const PREMIUM = "p-premium";
const BASIC = "p-basic";
const BOLSTER = "p-bolster";

function db(): FakeDb {
  return {
    products: [
      { id: PREMIUM, slug: "mpillow-premium" },
      { id: BASIC, slug: "mpillow-basic" },
      { id: BOLSTER, slug: "mbolster" },
    ],
    customer_purchase_lines: [
      { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-1" },
      { customer_id: ME, product_type: "bolster", tier: null, order_id: "o-1" },
      { customer_id: ME, product_type: "accessory", tier: null, order_id: "o-1" },
      { customer_id: "c-2", product_type: "pillow", tier: "basic", order_id: "o-2" },
    ],
    product_reviews: [
      { id: "r-1", customer_id: ME, product_id: PREMIUM, status: "rejected", created_at: "2026-11-01T02:00:00.000Z" },
      { id: "r-2", customer_id: ME, product_id: PREMIUM, order_id: "o-1", status: "approved", created_at: "2026-11-20T02:00:00.000Z" },
      { id: "r-3", customer_id: "c-2", product_id: BOLSTER, status: "approved", created_at: "2026-11-20T02:00:00.000Z" },
    ],
    points_ledger: [
      { customer_id: ME, kind: "review_checked", activity_key: PREMIUM, points: 100 },
      { customer_id: "c-2", kind: "google_review_linked", activity_key: "google", points: 50 },
    ],
    google_review_claims: [],
  };
}

const admin = (d: FakeDb) => fakeSupabaseAdmin(d) as unknown as SupabaseClient;

describe("loadAccountReviews", () => {
  it("lists each reviewed product bought, with the review it shows and what was paid for it", async () => {
    expect(await loadAccountReviews(admin(db()), ME)).toEqual({
      products: [
        {
          slug: "mpillow-premium",
          productId: PREMIUM,
          path: "/mpillow-premium",
          state: "approved",
          reviewId: "r-2",
          reviewedAt: "2026-11-20T02:00:00.000Z",
          verified: true,
          pointsPaid: true,
          pointsEarned: 100,
        },
        {
          slug: "mbolster",
          productId: BOLSTER,
          path: "/bolster",
          state: "none",
          reviewId: null,
          reviewedAt: null,
          verified: false,
          pointsPaid: false,
          pointsEarned: 0,
        },
      ],
      google: { claimed: false, claimedAt: null, paid: false },
    });
  });

  it("is empty for a Customer who bought none of the three", async () => {
    expect(await loadAccountReviews(admin(db()), "c-3")).toEqual({ products: [], google: { claimed: false, claimedAt: null, paid: false } });
  });

  it("shows a Google claim and a Google payment", async () => {
    const d = db();
    await saveGoogleReviewClaim(admin(d), ME);
    await saveGoogleReviewClaim(admin(d), ME);
    expect(d.google_review_claims).toHaveLength(1);
    d.google_review_claims![0].claimed_at = "2026-12-18T02:00:00.000Z";
    d.points_ledger!.push({ customer_id: ME, kind: "google_review_linked", activity_key: "google", points: 50 });
    expect((await loadAccountReviews(admin(d), ME)).google).toEqual({ claimed: true, claimedAt: "2026-12-18T02:00:00.000Z", paid: true });
  });

  describe("which review a product shows", () => {
    const shown = async (reviews: Record<string, unknown>[]) => {
      const d = db();
      d.product_reviews = reviews.map((r, i) => ({ id: `r-${i}`, customer_id: ME, product_id: PREMIUM, order_id: "o-1", ...r }));
      const premium = (await loadAccountReviews(admin(d), ME)).products.find((p) => p.slug === "mpillow-premium")!;
      return { state: premium.state, reviewId: premium.reviewId };
    };

    it("keeps an older approved review over a newer rejected one", async () => {
      expect(
        await shown([
          { status: "rejected", created_at: "2026-12-10T02:00:00.000Z" },
          { status: "approved", created_at: "2026-11-20T02:00:00.000Z" },
        ]),
      ).toEqual({ state: "approved", reviewId: "r-1" });
    });

    it("keeps an older pending review over a newer rejected one", async () => {
      expect(
        await shown([
          { status: "pending", created_at: "2026-11-20T02:00:00.000Z" },
          { status: "rejected", created_at: "2026-12-10T02:00:00.000Z" },
        ]),
      ).toEqual({ state: "pending", reviewId: "r-0" });
    });

    it("shows the newest of the pending and approved reviews", async () => {
      expect(
        await shown([
          { status: "approved", created_at: "2026-11-20T02:00:00.000Z" },
          { status: "pending", created_at: "2026-12-10T02:00:00.000Z" },
        ]),
      ).toEqual({ state: "pending", reviewId: "r-1" });
    });

    it("falls back to the newest rejected review only when none is pending or approved", async () => {
      expect(
        await shown([
          { status: "rejected", created_at: "2026-11-20T02:00:00.000Z" },
          { status: "rejected", created_at: "2026-12-10T02:00:00.000Z" },
        ]),
      ).toEqual({ state: "rejected", reviewId: "r-1" });
    });
  });

  describe("whether the review is tied to an order of that product", () => {
    const verified = async (orderId: string | null, lines: Record<string, unknown>[] = []) => {
      const d = db();
      d.customer_purchase_lines!.push(...lines);
      d.product_reviews = [{ id: "r-1", customer_id: ME, product_id: PREMIUM, order_id: orderId, status: "pending", created_at: "2026-12-10T02:00:00.000Z" }];
      return (await loadAccountReviews(admin(d), ME)).products.find((p) => p.slug === "mpillow-premium")!.verified;
    };

    it("is tied when the review's order bought this product", async () => {
      expect(await verified("o-1")).toBe(true);
    });

    it("is not tied without an order", async () => {
      expect(await verified(null)).toBe(false);
    });

    it("is not tied to an order that bought only something else", async () => {
      expect(await verified("o-9", [{ customer_id: ME, product_type: "bolster", tier: null, order_id: "o-9" }])).toBe(false);
    });

    it("is not tied to another Customer's order of the product", async () => {
      expect(await verified("o-8", [{ customer_id: "c-2", product_type: "pillow", tier: "premium", order_id: "o-8" }])).toBe(false);
    });
  });

  it("reads the points written for the product, not anyone else's or any other product's", async () => {
    const d = db();
    d.points_ledger = [
      { customer_id: ME, kind: "review_checked", activity_key: PREMIUM, points: 80 },
      { customer_id: "c-2", kind: "review_checked", activity_key: BOLSTER, points: 100 },
      { customer_id: ME, kind: "google_review_linked", activity_key: "google", points: 50 },
      { customer_id: ME, kind: "sleeper_saved", activity_key: BOLSTER, points: 30 },
    ];
    const products = (await loadAccountReviews(admin(d), ME)).products;
    expect(products.map((p) => [p.slug, p.pointsPaid, p.pointsEarned])).toEqual([
      ["mpillow-premium", true, 80],
      ["mbolster", false, 0],
    ]);
  });

  it("counts a review written from Write a review after buying as tied to its order, the order the review form stores", async () => {
    const d = db();
    d.product_reviews = [];
    for (const { slug, productId, state } of (await loadAccountReviews(admin(d), ME)).products) {
      expect(state).toBe("none");
      const [orderId] = await verifiedOrderIds(admin(d), ME, slug);
      d.product_reviews.push({ id: `r-${slug}`, customer_id: ME, product_id: productId, order_id: orderId ?? null, status: "pending", created_at: "2026-12-10T02:00:00.000Z" });
    }
    expect((await loadAccountReviews(admin(d), ME)).products.map((p) => [p.slug, p.state, p.verified])).toEqual([
      ["mpillow-premium", "pending", true],
      ["mbolster", "pending", true],
    ]);
  });
});
