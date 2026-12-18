import { NextResponse } from "next/server";
import { z } from "zod";
import { createHoldCheckout } from "@/lib/authorization-hold";
import { localeFromRequestCookie } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { clientIp, tooManyRequests } from "@/lib/rate-limit";
import { authorizeResultAccess } from "@/lib/results/access";
import { checkoutEmail } from "@/lib/results/owner";
import { cardRequestLapsed, isAwaitingCard } from "@/lib/results/awaiting-card";
import { cardHoldLines } from "@/lib/results/card-hold-lines";
import { renewCardRequest } from "@/lib/results/card-request-expire";
import { getPublicOrigin } from "@/lib/site-url";
import { errorTextWithoutStripeRequestId } from "@/lib/stripe/error-text";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({ token: z.string().uuid().nullish() });

const COLUMNS =
  "id, status, payment_intent_id, authorized_amount, currency, customer_email, customer_id, access_token, product_type, suggested_size, suggested_tier, suggested_length, paired_build_id, updated_at, data";

const CHECKOUT_LIFETIME_MS = 60 * 60_000;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const limited = await tooManyRequests([
    { bucket: "result-card-hold-ip", key: clientIp(req), windowMs: 10 * 60_000, max: 20 },
  ]);
  if (limited) return limited;

  const admin = supabaseAdmin();
  const { data: opened, error } = await admin.from("mp_config_responses").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: "We couldn't look up this Result." }, { status: 500 });
  if (!opened) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await authorizeResultAccess(opened, parsed.data.token ?? null))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const anchorId = opened.paired_build_id ?? opened.id;
  const { data: family, error: familyError } =
    opened.paired_build_id == null
      ? { data: [opened], error: null }
      : await admin.from("mp_config_responses").select(COLUMNS).eq("paired_build_id", anchorId);
  if (familyError) return NextResponse.json({ error: "We couldn't look up this Result." }, { status: 500 });
  const anchor = (family ?? []).find((r) => r.id === anchorId);
  if (!anchor || !isAwaitingCard(anchor)) {
    return NextResponse.json({ error: "This customisation is not waiting for a card." }, { status: 409 });
  }
  if (cardRequestLapsed(anchor.updated_at, new Date())) {
    return NextResponse.json(
      { error: "This link has expired. Nothing was charged. Please contact us to send a new one." },
      { status: 410 },
    );
  }
  const companion = (family ?? []).find((r) => r.id !== anchorId && isAwaitingCard(r)) ?? null;
  const hold = cardHoldLines(anchor, companion);

  try {
    await renewCardRequest(admin, anchorId);
  } catch (e) {
    console.error(`[results/card-hold] Could not renew the card request of ${anchorId}`, e);
  }

  const origin = getPublicOrigin(req);
  const page = `${origin}${withLocale(`/results/${anchorId}`, localeFromRequestCookie(req))}`;
  const tokenQuery = anchor.access_token ? `token=${anchor.access_token}&` : "";
  try {
    const checkout = await createHoldCheckout({
      amount: hold.total,
      currency: anchor.currency ?? "SGD",
      customerEmail: checkoutEmail(anchor),
      resultId: anchorId,
      successUrl: `${page}?${tokenQuery}session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${page}${anchor.access_token ? `?token=${anchor.access_token}` : ""}`,
      description: hold.lines[0].name,
      metadata: hold.metadata,
      ...(hold.lines.length > 1 ? { lines: hold.lines } : {}),
      expiresAt: new Date(Date.now() + CHECKOUT_LIFETIME_MS),
    });
    return NextResponse.json({ ok: true, checkoutUrl: checkout.url });
  } catch (e) {
    console.error(`[results/card-hold] Could not open Checkout for ${anchorId}`, e);
    return NextResponse.json(
      { error: errorTextWithoutStripeRequestId(e, "We couldn't open the card page. Please try again.") },
      { status: 502 },
    );
  }
}
