import { NextResponse } from "next/server";
import { z } from "zod";

import { type CollectAt, InPersonSchema, submitResult } from "@/app/api/results/hold/submit";
import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { getLocation } from "@/lib/locations";
import { recordResultWork } from "@/lib/results/staff-work-record";
import { getPublicOrigin } from "@/lib/site-url";
import { createOrderFromResult } from "@/lib/staff-orders/from-result";
import { payLinkUrl } from "@/lib/staff-orders/link";
import { findWaitingOrder } from "@/lib/staff-orders/waiting-order";
import { sendPaymentRequest } from "@/lib/staff-orders/send";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PaySchema = z.object({ pay: z.enum(["link", "in_store"]) });
const PaidAtTheCounter = z.object({
  deferred: z.literal(false).optional(),
  handover: z.literal(false).optional(),
  partnerAssistCode: z.string().trim().max(0).optional(),
});

export async function POST(req: Request) {
  const denied = await requireAdmin("orders-edit");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const how = PaySchema.safeParse(body);
  if (!how.success) return NextResponse.json({ error: "Say how it is paid: link or in_store" }, { status: 400 });
  if (!PaidAtTheCounter.safeParse(body).success) {
    return NextResponse.json(
      { error: "An in-person customisation is paid at the counter: no deferred submit, card request or partner assist" },
      { status: 400 },
    );
  }
  const parsed = InPersonSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  const admin = supabaseAdmin();

  const alreadyWaiting = (orderId: string) =>
    NextResponse.json(
      { error: "This customisation already has an order waiting for payment.", orderId },
      { status: 409 },
    );

  if (input.responseId) {
    const current = await findWaitingOrder(admin, input.responseId, { waitForWinner: false });
    if (current.kind === "error") return NextResponse.json({ error: current.message }, { status: 500 });
    if (current.kind === "waiting") return alreadyWaiting(current.orderId);
  }

  let collectAt: CollectAt | null = null;
  if (input.collectLocationId) {
    const studio = await getLocation(input.collectLocationId);
    if (!studio || studio.type !== "own" || !studio.address?.trim()) {
      return NextResponse.json({ error: "Pick one of our studios with an address." }, { status: 400 });
    }
    collectAt = { id: studio.id, name: studio.name, address: studio.address, postal_code: studio.postalCode };
  }

  const submitted = await submitResult(req, input, "in_person", collectAt);
  if (submitted instanceof Response) {
    if (!input.responseId) return submitted;
    const after = await findWaitingOrder(admin, input.responseId, { waitForWinner: submitted.status === 409 });
    if (after.kind === "waiting") return alreadyWaiting(after.orderId);
    if (after.kind !== "none" || !after.submitted) return submitted;
    const refused = await submitted.json().catch(() => ({}));
    return NextResponse.json({ ...refused, resultId: input.responseId }, { status: submitted.status });
  }

  const actor = { userId: ctx.userId, email: ctx.email };
  const created = await createOrderFromResult(admin, submitted.resultId, actor).catch((err: unknown) => ({
    ok: false as const,
    status: 500,
    error: err instanceof Error ? err.message : "Could not make the order",
  }));
  if (!created.ok) {
    if (created.status === 409 && !("orderId" in created)) {
      const after = await findWaitingOrder(admin, submitted.resultId, { waitForWinner: true });
      if (after.kind === "waiting") return alreadyWaiting(after.orderId);
    }
    return NextResponse.json(
      { error: created.error, resultId: submitted.resultId, ...("orderId" in created ? { orderId: created.orderId } : {}) },
      { status: created.status },
    );
  }

  await recordAdminAction({
    actor: { ...actor, memberId: ctx.memberId },
    action: "order.staff_create_from_result",
    entityType: "order",
    entityId: created.orderId,
    before: null,
    after: { order_number: created.orderNumber, result_ids: created.resultIds, total: created.total, pay: how.data.pay },
  });
  await recordResultWork({
    ctx,
    resultIds: created.resultIds,
    action: how.data.pay === "link" ? "result.pay_link_made" : "result.pay_in_store_made",
    after: { order_id: created.orderId, order_number: created.orderNumber, total: created.total, pay: how.data.pay },
  });

  const origin = getPublicOrigin(req);
  let emailed: { ok: true; sentTo: string } | { ok: false; error: string } | null = null;
  if (how.data.pay === "link") {
    const sent = await sendPaymentRequest(admin, created.orderId, { origin, actorEmail: ctx.email }).catch(
      (err: unknown) => ({ ok: false as const, status: 500, error: err instanceof Error ? err.message : "Email failed" }),
    );
    emailed = sent.ok ? { ok: true, sentTo: sent.sentTo } : { ok: false, error: sent.error };
  }

  return NextResponse.json(
    {
      ok: true,
      resultId: submitted.resultId,
      order: { id: created.orderId, order_number: created.orderNumber, total: created.total },
      fulfilment: input.fulfilment,
      handOverOnPayment: created.handOverOnPayment,
      link:
        how.data.pay === "link"
          ? { url: payLinkUrl(origin, created.token, created.locale), expires_at: created.expiresAt }
          : null,
      emailed,
    },
    { status: 201 },
  );
}
