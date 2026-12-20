import { after, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/auth/user";
import { linkCustomerToAuthUser } from "@/lib/auth/customer-identity";
import { notifyNewShopReview } from "@/lib/reviews/shop-reviews";
import { shopReviewByline } from "@/lib/reviews/shop-review-byline";
import { PUBLIC_REVIEW_COLUMNS, readApprovedReviews } from "@/lib/reviews/approved-reviews";
import { isReviewedProductSlug, verifiedOrderIds } from "@/lib/reviews/product-page-reviews";

export const runtime = "nodejs";

const CreateReviewSchema = z.object({
  product_id: z.string().uuid(),
  order_id: z.string().uuid().nullable().optional().default(null),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(300).nullable().optional().default(null),
  body: z.string().trim().max(5000).nullable().optional().default(null),
});

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const product_id = z.string().uuid().safeParse(searchParams.get("product_id"));
  if (!product_id.success) {
    return NextResponse.json({ error: "product_id is required" }, { status: 400 });
  }
  // ponytail: 1000 pages of approved reviews is far past any real product; it keeps the offset sane.
  const page = Math.min(Math.max(parseInt(searchParams.get("page") ?? "1", 10) || 1, 1), 1000);
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") ?? "20", 10) || 20, 1), 100);

  try {
    const { rows, total } = await readApprovedReviews(product_id.data, page, limit);
    return NextResponse.json({ ok: true, rows, total, page, limit });
  } catch (err) {
    console.error("[shop/reviews] list failed", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Failed to load reviews" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to write a review" }, { status: 401 });
  }
  if (!user.email) {
    return NextResponse.json({ error: "Add an email to your account to write a review" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const customer = await linkCustomerToAuthUser(user).catch(() => null);
  if (!customer) {
    return NextResponse.json({ error: "Failed to submit review" }, { status: 500 });
  }
  const admin = supabaseAdmin();

  const { data: product, error: productError } = await admin
    .from("products")
    .select("slug")
    .eq("id", parsed.data.product_id)
    .maybeSingle();
  if (productError) {
    console.error("[shop/reviews] product read failed", productError.message);
    return NextResponse.json({ error: "Failed to submit review" }, { status: 500 });
  }

  let orderId = parsed.data.order_id;
  if (isReviewedProductSlug(product?.slug)) {
    const bought = await verifiedOrderIds(admin, customer.id, product.slug).catch((err: unknown) => {
      console.error("[shop/reviews] purchase read failed", err instanceof Error ? err.message : err);
      return null;
    });
    if (!bought) return NextResponse.json({ error: "Failed to submit review" }, { status: 500 });
    if (orderId && !bought.includes(orderId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    orderId ??= bought[0] ?? null;
  } else if (orderId) {
    const { data: order } = await admin
      .from("orders")
      .select("id, order_items(product_variants(product_id))")
      .eq("id", orderId)
      .eq("customer_id", customer.id)
      .maybeSingle();
    const items = (order?.order_items ?? []) as unknown as { product_variants: { product_id: string } | null }[];
    if (!items.some((i) => i.product_variants?.product_id === parsed.data.product_id)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const { data, error } = await admin
    .from("product_reviews")
    .insert({
      ...parsed.data,
      order_id: orderId,
      author_name: shopReviewByline(customer),
      customer_id: customer.id,
      status: "pending",
    })
    .select(PUBLIC_REVIEW_COLUMNS)
    .single();
  if (error) {
    console.error("[shop/reviews] insert failed", error.message);
    return NextResponse.json({ error: "Failed to submit review" }, { status: 500 });
  }
  const reviewId = (data as { id?: string } | null)?.id;
  if (reviewId) after(() => notifyNewShopReview(reviewId));
  return NextResponse.json({ ok: true, row: data }, { status: 201 });
}
