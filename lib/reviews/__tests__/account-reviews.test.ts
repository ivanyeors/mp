import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

import { loadAccountReviews, saveGoogleReviewClaim } from "../account-reviews";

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
      { id: "r-2", customer_id: ME, product_id: PREMIUM, status: "approved", created_at: "2026-11-20T02:00:00.000Z" },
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
  it("lists each reviewed product bought, with the newest review's state and whether it was paid", async () => {
    expect(await loadAccountReviews(admin(db()), ME)).toEqual({
      products: [
        {
          slug: "mpillow-premium",
          productId: PREMIUM,
          path: "/mpillow-premium",
          state: "approved",
          reviewId: "r-2",
          reviewedAt: "2026-11-20T02:00:00.000Z",
          pointsPaid: true,
        },
        { slug: "mbolster", productId: BOLSTER, path: "/bolster", state: "none", reviewId: null, reviewedAt: null, pointsPaid: false },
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
});
