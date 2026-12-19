import type { SupabaseClient } from "@supabase/supabase-js";

import { REVIEWED_PRODUCTS, REVIEWED_PRODUCT_SLUGS, reviewedProductForLine, type ReviewedProductSlug } from "./product-page-reviews";

export type AccountReviewState = "none" | "pending" | "approved" | "rejected";

export type AccountProductReview = {
  slug: ReviewedProductSlug;
  productId: string;
  path: string;
  state: AccountReviewState;
  reviewId: string | null;
  reviewedAt: string | null;
  pointsPaid: boolean;
};

export type AccountGoogleReview = {
  claimed: boolean;
  claimedAt: string | null;
  paid: boolean;
};

export type AccountReviews = {
  products: AccountProductReview[];
  google: AccountGoogleReview;
};

type LineRow = { product_type: string | null; tier: string | null };
type ProductRow = { id: string; slug: string };
type ReviewRow = { id: string; product_id: string; status: string; created_at: string };
type EntryRow = { kind: string; activity_key: string | null };

const isState = (s: string): s is Exclude<AccountReviewState, "none"> => s === "pending" || s === "approved" || s === "rejected";

export async function loadAccountReviews(admin: SupabaseClient, customerId: string): Promise<AccountReviews> {
  const [lines, entries, claim] = await Promise.all([
    admin.from("customer_purchase_lines").select("product_type, tier").eq("customer_id", customerId),
    admin
      .from("points_ledger")
      .select("kind, activity_key")
      .eq("customer_id", customerId)
      .in("kind", ["review_checked", "google_review_linked"]),
    admin.from("google_review_claims").select("claimed_at").eq("customer_id", customerId).maybeSingle(),
  ]);
  if (lines.error) throw new Error(`Could not read what was bought: ${lines.error.message}`);
  if (entries.error) throw new Error(`Could not read the review points: ${entries.error.message}`);
  if (claim.error) throw new Error(`Could not read the Google review: ${claim.error.message}`);

  const paid = (entries.data ?? []) as EntryRow[];
  const claimedAt = (claim.data as { claimed_at?: string } | null)?.claimed_at ?? null;
  const google: AccountGoogleReview = {
    claimed: claimedAt !== null,
    claimedAt,
    paid: paid.some((e) => e.kind === "google_review_linked"),
  };

  const bought = new Set(((lines.data ?? []) as LineRow[]).map(reviewedProductForLine));
  const slugs = REVIEWED_PRODUCT_SLUGS.filter((s) => bought.has(s));
  if (!slugs.length) return { products: [], google };

  const { data: productData, error: productError } = await admin.from("products").select("id, slug").in("slug", slugs);
  if (productError) throw new Error(`Could not read the products: ${productError.message}`);
  const idBySlug = new Map(((productData ?? []) as ProductRow[]).map((p) => [p.slug, String(p.id)]));
  const ids = [...idBySlug.values()];
  if (!ids.length) return { products: [], google };

  const { data: reviewData, error: reviewError } = await admin
    .from("product_reviews")
    .select("id, product_id, status, created_at")
    .eq("customer_id", customerId)
    .in("product_id", ids)
    .order("created_at", { ascending: false });
  if (reviewError) throw new Error(`Could not read the reviews: ${reviewError.message}`);
  const reviews = (reviewData ?? []) as ReviewRow[];
  const paidProducts = new Set(paid.filter((e) => e.kind === "review_checked").map((e) => e.activity_key));

  const products = slugs.flatMap((slug): AccountProductReview[] => {
    const productId = idBySlug.get(slug);
    if (!productId) return [];
    const newest = reviews.find((r) => String(r.product_id) === productId && isState(r.status));
    return [
      {
        slug,
        productId,
        path: REVIEWED_PRODUCTS[slug].path,
        state: newest && isState(newest.status) ? newest.status : "none",
        reviewId: newest ? String(newest.id) : null,
        reviewedAt: newest?.created_at ?? null,
        pointsPaid: paidProducts.has(productId),
      },
    ];
  });
  return { products, google };
}

export function googleStepReview(products: readonly AccountProductReview[]): AccountProductReview | null {
  const sent = products.filter((p) => p.state === "pending" || p.state === "approved");
  return sent.sort((a, b) => (b.reviewedAt ?? "").localeCompare(a.reviewedAt ?? ""))[0] ?? null;
}

export async function saveGoogleReviewClaim(admin: SupabaseClient, customerId: string): Promise<void> {
  const { data, error } = await admin.from("google_review_claims").select("customer_id").eq("customer_id", customerId).maybeSingle();
  if (error) throw new Error(`Could not save the Google review: ${error.message}`);
  if (data) return;
  const { error: insertError } = await admin.from("google_review_claims").insert({ customer_id: customerId });
  if (insertError && insertError.code !== "23505") throw new Error(`Could not save the Google review: ${insertError.message}`);
}
