import { NextResponse } from "next/server";
import { z } from "zod";

import { type CollectAt, InPersonSchema, submitResult } from "@/app/api/results/hold/submit";
import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { getLocation } from "@/lib/locations";
import { getPublicOrigin } from "@/lib/site-url";
import { createOrderFromResult } from "@/lib/staff-orders/from-result";
import { payLinkUrl } from "@/lib/staff-orders/link";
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
  const denied = await requireAdmin("orders");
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

  const waitingOrder = async (resultId: string | undefined): Promise<Response | null> => {
    if (!resultId) return null;
    const { data: current, error } = await admin
      .from("mp_config_responses")
      .select("status, order_id")
      .eq("id", resultId)
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (current?.status !== "awaiting_payment" || !current.order_id) return null;
    return NextResponse.json(
      { error: "This customisation already has an order waiting for payment.", orderId: current.order_id },
      { status: 409 },
    );
  };

  const alreadyOrdered = await waitingOrder(input.responseId);
  if (alreadyOrdered) return alreadyOrdered;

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
    const lostTheRace = submitted.status === 409 ? await waitingOrder(input.responseId) : null;
    return lostTheRace?.status === 409 ? lostTheRace : submitted;
  }

  const actor = { userId: ctx.userId, email: ctx.email };
  const created = await createOrderFromResult(admin, submitted.resultId, actor).catch((err: unknown) => ({
    ok: false as const,
    status: 500,
    error: err instanceof Error ? err.message : "Could not make the order",
  }));
  if (!created.ok) {
    const lostTheRace = created.status === 409 && !("orderId" in created) ? await waitingOrder(submitted.resultId) : null;
    if (lostTheRace?.status === 409) return lostTheRace;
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
