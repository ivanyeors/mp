import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { loadAdminOrderMpConfigLinks } from "@/lib/ecommerce/admin/order-detail";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import { currentStaff, recordResultWork } from "@/lib/results/staff-work-record";

export const runtime = "nodejs";

const ParamsSchema = z.object({ id: z.string().uuid() });

const AWAITING_PAYMENT_LOCKED =
  "This Result is awaiting payment on its Order, so it stays linked to that Order. Take the payment, or cancel the Order to free it.";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("orders");
  if (denied) return denied;

  const { id } = await ctx.params;
  const parsed = ParamsSchema.safeParse({ id });
  if (!parsed.success) return NextResponse.json({ error: "Invalid order id" }, { status: 400 });

  const result = await loadAdminOrderMpConfigLinks(parsed.data.id);

  return NextResponse.json(result.body, { status: result.status });
}

const PostBodySchema = z.union([
  z.object({ response_id: z.string().uuid() }),
  z.object({ create: z.literal(true) }),
]);

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("orders-edit");
  if (denied) return denied;

  const { id: orderId } = await ctx.params;
  const paramsParsed = ParamsSchema.safeParse({ id: orderId });
  if (!paramsParsed.success) return NextResponse.json({ error: "Invalid order id" }, { status: 400 });

  const body = await req.json().catch(() => null);
  const parsed = PostBodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const admin = supabaseAdmin();

  const { data: order } = await admin
    .from("orders")
    .select("id, shipping_address")
    .eq("id", paramsParsed.data.id)
    .single();

  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  if ("response_id" in parsed.data) {
    const { data: target, error: readErr } = await admin
      .from("mp_config_responses")
      .select("status")
      .eq("id", parsed.data.response_id)
      .maybeSingle();
    if (readErr) return NextResponse.json({ error: readErr.message }, { status: 500 });
    if (target?.status === "awaiting_payment") {
      return NextResponse.json({ error: AWAITING_PAYMENT_LOCKED, code: "awaiting_payment" }, { status: 409 });
    }
    const { data: linked, error } = await admin
      .from("mp_config_responses")
      .update({ order_id: order.id })
      .eq("id", parsed.data.response_id)
      .is("order_id", null)
      .select("id");

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await recordResultWork({
      ctx: await currentStaff(),
      resultIds: (linked ?? []).map((r) => r.id),
      action: "result.order_link",
      before: { order_id: null },
      after: { order_id: order.id },
    });

    return NextResponse.json({ ok: true, linked: parsed.data.response_id });
  }

  const addr = order.shipping_address as { recipient?: string } | null;
  const newId = crypto.randomUUID();

  const { error } = await admin.from("mp_config_responses").insert({
    id: newId,
    data: {
      name: addr?.recipient ?? "",
      gender: "",
      ageGroup: "",
      bloodPressureLevel: "",
      earDiscomfortSideSleep: "",
      bedFirmness: "",
      acidReflux: "",
      shoulderLength: "",
      neckToBack: "",
      headToBack: "",
      neckLength: "",
    },
    is_final: false,
    source: "manual",
    order_id: order.id,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recordResultWork({
    ctx: await currentStaff(),
    resultIds: [newId],
    action: "result.created_for_order",
    after: { order_id: order.id, source: "manual" },
  });

  return NextResponse.json({ ok: true, created: newId });
}

const DeleteBodySchema = z.object({ response_id: z.string().uuid() });

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("orders-edit");
  if (denied) return denied;

  const { id: orderId } = await ctx.params;
  const paramsParsed = ParamsSchema.safeParse({ id: orderId });
  if (!paramsParsed.success) return NextResponse.json({ error: "Invalid order id" }, { status: 400 });

  const body = await req.json().catch(() => null);
  const parsed = DeleteBodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: target, error: readErr } = await admin
    .from("mp_config_responses")
    .select("status")
    .eq("id", parsed.data.response_id)
    .eq("order_id", paramsParsed.data.id)
    .maybeSingle();
  if (readErr) return NextResponse.json({ error: readErr.message }, { status: 500 });
  if (target?.status === "awaiting_payment") {
    return NextResponse.json({ error: AWAITING_PAYMENT_LOCKED, code: "awaiting_payment" }, { status: 409 });
  }
  const { data: unlinked, error } = await admin
    .from("mp_config_responses")
    .update({ order_id: null, order_item_id: null })
    .eq("id", parsed.data.response_id)
    .eq("order_id", paramsParsed.data.id)
    .select("id");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recordResultWork({
    ctx: await currentStaff(),
    resultIds: (unlinked ?? []).map((r) => r.id),
    action: "result.order_unlink",
    before: { order_id: paramsParsed.data.id },
    after: { order_id: null },
  });

  return NextResponse.json({ ok: true, unlinked: parsed.data.response_id });
}
