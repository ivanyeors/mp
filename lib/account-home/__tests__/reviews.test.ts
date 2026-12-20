import { describe, expect, it } from "vitest";
import type { OwnPillowView } from "@/lib/customer-pillow/view";
import type { AccountProductReview } from "@/lib/reviews/account-reviews";
import { googleStepReview } from "@/lib/reviews/account-reviews";
import { googleStep, reviewedProductName, whoseItIs, type HomeReviews } from "../reviews";
import type { HomePerson } from "../tiles";

const person = (name: string | null, tier: "basic" | "premium" | null, arrivedOn: string | null, bolsters = 0): HomePerson => ({
  key: name ?? "you",
  name,
  pillow: tier ? { view: { size: "M" } as OwnPillowView, product: "x", tier, arrivedOn, orderNumber: null, orderItemId: null } : null,
  bolsters: Array.from({ length: bolsters }, (_, i) => ({ key: `b#${i}`, arrivedOn, orderNumber: null })),
});

const product = (slug: AccountProductReview["slug"], state: AccountProductReview["state"], reviewedAt: string | null): AccountProductReview => ({
  slug,
  productId: slug,
  path: `/${slug}`,
  state,
  reviewId: reviewedAt ? `r-${slug}` : null,
  reviewedAt,
  verified: true,
  pointsPaid: false,
  pointsEarned: 0,
});

describe("whose each reviewed product is", () => {
  it("names one holder, the account holder as Your", () => {
    expect(whoseItIs("mpillow-basic", [person("Mum", "basic", "2026-08-23")])).toEqual({ whose: "Mum's pillow", arrivedOn: "2026-08-23" });
    expect(whoseItIs("mpillow-premium", [person(null, "premium", "2026-11-20")])).toEqual({ whose: "Your pillow", arrivedOn: "2026-11-20" });
    expect(whoseItIs("mbolster", [person("Dad", null, "2026-11-20", 1)])).toEqual({ whose: "Dad's bolster", arrivedOn: "2026-11-20" });
  });

  it("lists several holders of the same product, with no single arrival date", () => {
    const people = [person(null, "basic", "2026-08-23"), person("Mum", "basic", "2026-09-01"), person("Dad", "basic", "2026-09-01")];
    expect(whoseItIs("mpillow-basic", people)).toEqual({ whose: "For you, Mum and Dad", arrivedOn: null });
    expect(whoseItIs("mbolster", [person("Dad", null, "2026-11-20", 2)])).toEqual({ whose: "Dad's bolster", arrivedOn: null });
  });

  it("names nobody when no named pillow matches, so the row still shows", () => {
    expect(whoseItIs("mpillow-premium", [person("Mum", "basic", "2026-08-23")])).toEqual({ whose: null, arrivedOn: null });
    expect(whoseItIs("mbolster", [])).toEqual({ whose: null, arrivedOn: null });
  });

  it("names the three products as the brand does", () => {
    expect(["mpillow-premium", "mpillow-basic", "mbolster"].map((s) => reviewedProductName(s as AccountProductReview["slug"]))).toEqual([
      "Premium Mpillow",
      "Basic Mpillow",
      "Mbolster",
    ]);
  });
});

describe("the Google step", () => {
  const reviews = (over: Partial<HomeReviews> = {}): HomeReviews => ({
    products: [product("mpillow-premium", "approved", "2026-12-01T03:00:00Z"), product("mpillow-basic", "pending", "2026-12-16T03:00:00Z")],
    google: { claimed: false, claimedAt: null, paid: false },
    pointsOn: true,
    amounts: { review: 100, google: 50 },
    googleUrl: "https://g.page/r/x/review",
    googleText: "Words",
    ...over,
  });

  it("belongs to the newest review that is pending or approved", () => {
    expect(googleStepReview(reviews().products)?.slug).toBe("mpillow-basic");
    expect(googleStepReview([product("mpillow-premium", "rejected", "2026-12-18T03:00:00Z"), product("mbolster", "approved", "2026-12-02T03:00:00Z")])?.slug).toBe(
      "mbolster",
    );
    expect(googleStepReview([product("mpillow-basic", "rejected", "2026-12-18T03:00:00Z"), product("mbolster", "none", null)])).toBeNull();
  });

  it("is offered until Google is paid, and only with a usable link", () => {
    expect(googleStep(reviews())).toEqual({ review: reviews().products[1], claimed: false, url: "https://g.page/r/x/review", text: "Words" });
    expect(googleStep(reviews({ google: { claimed: true, claimedAt: "2026-12-17T03:00:00Z", paid: false } }))?.claimed).toBe(true);
    expect(googleStep(reviews({ google: { claimed: true, claimedAt: "2026-12-17T03:00:00Z", paid: true } }))).toBeNull();
    expect(googleStep(reviews({ googleUrl: null }))).toBeNull();
  });

  it("is offered whatever the amount, even 0", () => {
    expect(googleStep(reviews({ amounts: { review: 0, google: 0 } }))).not.toBeNull();
  });
});
