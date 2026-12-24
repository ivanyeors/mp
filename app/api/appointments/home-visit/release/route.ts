import { NextResponse } from "next/server";

import { releaseUnpaidHomeVisit } from "@/lib/appointments/home-visit-payment";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { clientIp, tooManyRequests } from "@/lib/rate-limit";
import { getPublicOrigin } from "@/lib/site-url";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const orderId = url.searchParams.get("order") ?? "";
  const lang = url.searchParams.get("lang") ?? "";
  const locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const origin = getPublicOrigin(req);
  const booking = `${origin}${withLocale("/appointments?type=customisation&visit=home", locale)}`;

  if (!UUID.test(orderId)) return NextResponse.redirect(booking, 303);

  const limited = await tooManyRequests([
    { bucket: "home-visit-release-ip", key: clientIp(req), windowMs: 10 * 60_000, max: 30 },
  ]);
  if (limited) return limited;

  try {
    const result = await releaseUnpaidHomeVisit(supabaseAdmin(), orderId);
    if (result === "paid") return NextResponse.redirect(`${origin}${withLocale("/account/bookings", locale)}`, 303);
  } catch (e) {
    console.error(`[home-visit/release] ${orderId}:`, e instanceof Error ? e.message : e);
  }
  return NextResponse.redirect(booking, 303);
}

export async function POST(req: Request) {
  const body = await req.text().catch(() => "");
  let orderId = "";
  try {
    const parsed: unknown = JSON.parse(body);
    const order = (parsed as { order?: unknown } | null)?.order;
    if (typeof order === "string") orderId = order;
  } catch {
    orderId = "";
  }
  if (!UUID.test(orderId)) return NextResponse.json({ ok: false, error: "Not found" }, { status: 400 });

  const limited = await tooManyRequests([
    { bucket: "home-visit-release-ip", key: clientIp(req), windowMs: 10 * 60_000, max: 30 },
  ]);
  if (limited) return limited;

  try {
    const result = await releaseUnpaidHomeVisit(supabaseAdmin(), orderId);
    return NextResponse.json({ ok: true, paid: result === "paid" });
  } catch (e) {
    console.error(`[home-visit/release] ${orderId}:`, e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false, error: "The time could not be released" }, { status: 502 });
  }
}
