import type { SupabaseClient } from "@supabase/supabase-js";

import { PUBLIC_REVIEW_COLUMNS } from "@/lib/reviews/approved-reviews";
import type { LearnPageKey } from "@/lib/seo/learn-pages";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { PublicProductReview } from "@/lib/types/ecommerce";

type ReviewedProduct = {
  productType: "pillow" | "bolster";
  tier: "basic" | "premium" | null;
  path: string;
  learnPage: LearnPageKey;
};

export const REVIEWED_PRODUCTS = {
  "mpillow-premium": { productType: "pillow", tier: "premium", path: "/mpillow-premium", learnPage: "premium-mpillow" },
  "mpillow-basic": { productType: "pillow", tier: "basic", path: "/mpillow-basic", learnPage: "basic-mpillow" },
  mbolster: { productType: "bolster", tier: null, path: "/bolster", learnPage: "mbolster" },
} as const satisfies Record<string, ReviewedProduct>;

export type ReviewedProductSlug = keyof typeof REVIEWED_PRODUCTS;

export const REVIEWED_PRODUCT_SLUGS = Object.keys(REVIEWED_PRODUCTS) as ReviewedProductSlug[];

export function isReviewedProductSlug(slug: string | null | undefined): slug is ReviewedProductSlug {
  return typeof slug === "string" && Object.hasOwn(REVIEWED_PRODUCTS, slug);
}

export function reviewedProductForLearnPage(page: LearnPageKey): ReviewedProductSlug | null {
  return REVIEWED_PRODUCT_SLUGS.find((slug) => REVIEWED_PRODUCTS[slug].learnPage === page) ?? null;
}

export function reviewedProductForLine(line: { product_type: string | null; tier: string | null }): ReviewedProductSlug | null {
  return (
    REVIEWED_PRODUCT_SLUGS.find(
      (slug) => REVIEWED_PRODUCTS[slug].productType === line.product_type && REVIEWED_PRODUCTS[slug].tier === (line.tier ?? null),
    ) ?? null
  );
}

export type ProductPageReview = PublicProductReview & { verified: boolean; size: string | null };

export type StarCount = { stars: 1 | 2 | 3 | 4 | 5; count: number };

export type ProductPageReviews = {
  productId: string;
  average: number;
  count: number;
  distribution: StarCount[];
  reviews: ProductPageReview[];
};

export type HomeReview = ProductPageReview & { slug: ReviewedProductSlug };

type ReviewRow = PublicProductReview & { product_id: string; order_id: string | null; customer_id: string | null };

type PurchaseLine = {
  customer_id: string;
  order_id: string;
  product_type: string | null;
  tier: string | null;
  size: string | null;
};

const REVIEW_ROW_COLUMNS = `${PUBLIC_REVIEW_COLUMNS}, product_id, order_id, customer_id`;

export function summariseRatings(ratings: readonly number[]): Pick<ProductPageReviews, "average" | "count" | "distribution"> {
  const count = ratings.length;
  const average = count ? ratings.reduce((sum, r) => sum + r, 0) / count : 0;
  const distribution = ([5, 4, 3, 2, 1] as const).map((stars) => ({
    stars,
    count: ratings.filter((r) => r === stars).length,
  }));
  return { average, count, distribution };
}

export function pickHomeReviews<T extends { body: string | null; created_at: string }>(rows: readonly T[], max = 3): T[] {
  return rows
    .filter((r) => (r.body ?? "").trim() !== "")
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, max);
}

async function withPurchases(
  admin: SupabaseClient,
  rows: readonly ReviewRow[],
  slugOf: (productId: string) => ReviewedProductSlug | undefined,
): Promise<ProductPageReview[]> {
  const orderIds = [...new Set(rows.map((r) => r.order_id).filter((id): id is string => Boolean(id)))];
  let lines: PurchaseLine[] = [];
  if (orderIds.length) {
    const { data, error } = await admin
      .from("customer_purchase_lines")
      .select("customer_id, order_id, product_type, tier, size")
      .in("order_id", orderIds);
    if (error) throw new Error(error.message);
    lines = (data ?? []) as PurchaseLine[];
  }
  return rows.map((row) => {
    const slug = slugOf(row.product_id);
    const line = row.order_id
      ? lines.find(
          (l) =>
            l.order_id === row.order_id &&
            l.customer_id === row.customer_id &&
            slug !== undefined &&
            reviewedProductForLine(l) === slug,
        )
      : undefined;
    return {
      id: row.id,
      rating: row.rating,
      title: row.title,
      body: row.body,
      author_name: row.author_name,
      created_at: row.created_at,
      store_reply: row.store_reply,
      store_reply_at: row.store_reply_at,
      verified: Boolean(line),
      size: line?.size ?? null,
    };
  });
}

export async function loadProductPageReviews(
  slug: ReviewedProductSlug,
  admin: SupabaseClient = supabaseAdmin(),
): Promise<ProductPageReviews | null> {
  const { data: product, error } = await admin.from("products").select("id").eq("slug", slug).maybeSingle();
  if (error) throw new Error(error.message);
  if (!product) return null;
  const productId = String(product.id);

  // ponytail: reads every approved review of the product (PostgREST caps it at 1000 rows); past that the summary needs a SQL aggregate and the list a page.
  const { data, error: readError } = await admin
    .from("product_reviews")
    .select(REVIEW_ROW_COLUMNS)
    .eq("product_id", productId)
    .eq("status", "approved")
    .order("created_at", { ascending: false });
  if (readError) throw new Error(readError.message);

  const reviews = await withPurchases(admin, (data ?? []) as unknown as ReviewRow[], () => slug);
  return { productId, ...summariseRatings(reviews.map((r) => r.rating)), reviews };
}

export async function loadHomeReviews(admin: SupabaseClient = supabaseAdmin()): Promise<HomeReview[]> {
  const { data: products, error } = await admin.from("products").select("id, slug").in("slug", REVIEWED_PRODUCT_SLUGS);
  if (error) throw new Error(error.message);
  const slugById = new Map<string, ReviewedProductSlug>();
  for (const p of products ?? []) {
    if (isReviewedProductSlug(p.slug)) slugById.set(String(p.id), p.slug);
  }
  if (!slugById.size) return [];

  // ponytail: the 60 newest approved reviews are where the three with text come from; a run of 60 without text would leave the row short.
  const { data, error: readError } = await admin
    .from("product_reviews")
    .select(REVIEW_ROW_COLUMNS)
    .in("product_id", [...slugById.keys()])
    .eq("status", "approved")
    .order("created_at", { ascending: false })
    .limit(60);
  if (readError) throw new Error(readError.message);

  const picked = pickHomeReviews((data ?? []) as unknown as ReviewRow[]);
  const reviews = await withPurchases(admin, picked, (id) => slugById.get(id));
  return reviews.map((review, i) => ({ ...review, slug: slugById.get(picked[i].product_id)! }));
}

export async function verifiedOrderIds(
  admin: SupabaseClient,
  customerId: string,
  slug: ReviewedProductSlug,
): Promise<string[]> {
  const { data, error } = await admin
    .from("customer_purchase_lines")
    .select("order_id, product_type, tier, paid_at")
    .eq("customer_id", customerId)
    .eq("product_type", REVIEWED_PRODUCTS[slug].productType)
    .order("paid_at", { ascending: false });
  if (error) throw new Error(error.message);
  const ids = ((data ?? []) as Array<{ order_id: string; product_type: string; tier: string | null }>)
    .filter((l) => reviewedProductForLine(l) === slug)
    .map((l) => l.order_id);
  return [...new Set(ids)];
}
