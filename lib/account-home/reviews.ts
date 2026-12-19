import type { SupabaseClient } from "@supabase/supabase-js";

import { isUsableReviewUrl } from "@/lib/aftercare/review-request";
import { loadReviewRequestSettings } from "@/lib/aftercare/review-request-server";
import { readActivityAmounts } from "@/lib/points/activity";
import { readPointsSettings } from "@/lib/points/server";
import { googleStepReview, loadAccountReviews, type AccountProductReview, type AccountReviews } from "@/lib/reviews/account-reviews";
import { REVIEWED_PRODUCTS, type ReviewedProductSlug } from "@/lib/reviews/product-page-reviews";
import { pillowProduct, type HomePerson } from "./tiles";

export type HomeReviews = AccountReviews & {
  pointsOn: boolean;
  amounts: { review: number; google: number };
  googleUrl: string | null;
  googleText: string | null;
};

export type GoogleStep = {
  review: AccountProductReview;
  claimed: boolean;
  url: string;
  text: string | null;
};

async function readReviewText(admin: SupabaseClient, customerId: string, reviewId: string): Promise<string | null> {
  const { data, error } = await admin
    .from("product_reviews")
    .select("title, body")
    .eq("id", reviewId)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (error) throw new Error(`Could not read the review: ${error.message}`);
  const row = data as { title: string | null; body: string | null } | null;
  return row?.body?.trim() || row?.title?.trim() || null;
}

export async function loadHomeReviews(admin: SupabaseClient, customerId: string): Promise<HomeReviews | null> {
  const [reviews, amounts, points, settings] = await Promise.all([
    loadAccountReviews(admin, customerId),
    readActivityAmounts(admin, customerId),
    readPointsSettings(admin),
    loadReviewRequestSettings(admin),
  ]);
  if (!reviews.products.length) return null;
  const step = reviews.google.paid ? null : googleStepReview(reviews.products);
  return {
    ...reviews,
    pointsOn: points.enabled,
    amounts: { review: amounts.review, google: amounts.googleReview },
    googleUrl: isUsableReviewUrl(settings.googleReviewUrl) ? settings.googleReviewUrl : null,
    googleText: step?.reviewId ? await readReviewText(admin, customerId, step.reviewId) : null,
  };
}

export function googleStep(reviews: HomeReviews): GoogleStep | null {
  const review = googleStepReview(reviews.products);
  if (!review || reviews.google.paid || !reviews.googleUrl) return null;
  return { review, claimed: reviews.google.claimed, url: reviews.googleUrl, text: reviews.googleText };
}

export function reviewedProductName(slug: ReviewedProductSlug): string {
  const product = REVIEWED_PRODUCTS[slug];
  return product.productType === "bolster" ? "Mbolster" : pillowProduct(product.tier);
}

function holders(slug: ReviewedProductSlug, people: readonly HomePerson[]): { name: string | null; arrivedOn: string | null }[] {
  const product = REVIEWED_PRODUCTS[slug];
  if (product.productType === "bolster") {
    return people.flatMap((p) => p.bolsters.map((b) => ({ name: p.name, arrivedOn: b.arrivedOn })));
  }
  return people.flatMap((p) => (p.pillow?.tier === product.tier ? [{ name: p.name, arrivedOn: p.pillow.arrivedOn }] : []));
}

const listed = (names: readonly string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

export function whoseItIs(slug: ReviewedProductSlug, people: readonly HomePerson[]): { whose: string | null; arrivedOn: string | null } {
  const held = holders(slug, people);
  const names = [...new Set(held.map((h) => h.name))];
  const thing = REVIEWED_PRODUCTS[slug].productType === "bolster" ? "bolster" : "pillow";
  const arrivedOn = held.length === 1 ? (held[0]?.arrivedOn ?? null) : null;
  if (!names.length) return { whose: null, arrivedOn };
  if (names.length === 1) return { whose: names[0] ? `${names[0]}'s ${thing}` : `Your ${thing}`, arrivedOn };
  return { whose: `For ${listed(names.map((n) => n ?? "you"))}`, arrivedOn };
}
