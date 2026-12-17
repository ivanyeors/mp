import { NextResponse } from "next/server";
import { z } from "zod";

import { clientIp, tooManyRequests } from "@/lib/rate-limit";
import { getCurrentCustomerId } from "@/lib/shop/customer-addresses";
import { isPayLinkToken } from "@/lib/staff-orders/shared";
import { applyPayLinkPoints, removePayLinkPoints, type PointsOutcome } from "@/lib/staff-orders/points";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ApplySchema = z.object({ points: z.number().int() });

const reply = (outcome: PointsOutcome) =>
  outcome.ok
    ? NextResponse.json({ ok: true, total: outcome.total })
    : NextResponse.json({ error: outcome.error, code: outcome.code }, { status: outcome.status });

async function guard(req: Request, token: string): Promise<Response | null> {
  if (!isPayLinkToken(token)) return NextResponse.json({ error: "This payment link doesn't exist." }, { status: 404 });
  return tooManyRequests([
    { bucket: "pay-points-ip", key: clientIp(req), windowMs: 10 * 60_000, max: 30 },
    { bucket: "pay-points-token", key: token, windowMs: 10 * 60_000, max: 10 },
  ]);
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const blocked = await guard(req, token);
  if (blocked) return blocked;
  const parsed = ApplySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Points are used in steps of 100 (S$1).", code: "invalid" }, { status: 400 });
  try {
    return reply(await applyPayLinkPoints(supabaseAdmin(), token, { sessionCustomerId: await getCurrentCustomerId(), points: parsed.data.points }));
  } catch (err) {
    console.error("[pay/points] apply failed:", err);
    return NextResponse.json({ error: "We couldn't apply your points. Please try again.", code: "error" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const blocked = await guard(req, token);
  if (blocked) return blocked;
  try {
    return reply(await removePayLinkPoints(supabaseAdmin(), token, { sessionCustomerId: await getCurrentCustomerId() }));
  } catch (err) {
    console.error("[pay/points] remove failed:", err);
    return NextResponse.json({ error: "We couldn't take your points off. Please try again.", code: "error" }, { status: 500 });
  }
}
