import type { SupabaseClient } from "@supabase/supabase-js";
import { sendShippingEmail } from "@/lib/email";
import { whyStatusChangeRefused } from "@/lib/staff-orders/result-status-guard";
import { collectLocationOf, isSelfCollectAddress } from "@/lib/shipping/self-collect";
import { deductOrderStockOrFlag, deductStockWhenSold } from "./order-stock";
import { COLLECTABLE_ORDER_STATUSES, PARTIALLY_REFUNDED, isCollectable } from "./fulfilment-action";
import { isUnpaidOrderStatus } from "./sold-status";

export interface MarkShippedInput {
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  extra?: Record<string, unknown>;
  message?: string;
  metadata?: Record<string, unknown>;
}

export type FulfilmentResult =
  | { ok: true; row: Record<string, unknown> }
  | { ok: false; status: number; error: string };

export async function markOrderShipped(
  admin: SupabaseClient,
  orderId: string,
  input: MarkShippedInput,
): Promise<FulfilmentResult> {
  const now = new Date().toISOString();
  const update: Record<string, unknown> = { ...input.extra, status: "shipped", shipped_at: now };
  if (input.trackingNumber) update.tracking_number = input.trackingNumber;
  if (input.trackingUrl) update.tracking_url = input.trackingUrl;

  const { data: before } = await admin.from("orders").select("status").eq("id", orderId).maybeSingle();
  const refused = await whyStatusChangeRefused(admin, orderId, before?.status, "shipped").catch((err: unknown) =>
    err instanceof Error ? err.message : "Could not check the order's customisation",
  );
  if (refused) return { ok: false, status: 409, error: refused };
  const { data, error } = await admin.from("orders").update(update).eq("id", orderId).select("*").single();
  if (error || !data) {
    const notFound = !data || /not found|no rows/i.test(error?.message ?? "");
    return notFound
      ? { ok: false, status: 404, error: "Order not found" }
      : { ok: false, status: 500, error: error!.message };
  }
  await deductStockWhenSold(admin, orderId, before?.status, "shipped");

  const message =
    input.message ??
    (input.trackingNumber
      ? `Order shipped. Tracking: ${input.trackingNumber}${input.trackingUrl ? ` — ${input.trackingUrl}` : ""}`
      : "Order marked as shipped.");

  await admin.from("order_timeline").insert({
    order_id: orderId,
    event_type: "order_shipped",
    message,
    metadata: {
      tracking_number: input.trackingNumber ?? null,
      tracking_url: input.trackingUrl ?? null,
      shipped_at: now,
      ...input.metadata,
    },
  });

  try {
    await sendShippingEmail(orderId, data, admin);
  } catch (err) {
    console.error(`[fulfilment] Shipping email failed for ${orderId}:`, err);
  }

  return { ok: true, row: data as Record<string, unknown> };
}

export async function markOrderCollected(admin: SupabaseClient, orderId: string): Promise<FulfilmentResult> {
  const { data: before, error: readError } = await admin
    .from("orders")
    .select("status, shipping_address, delivered_at")
    .eq("id", orderId)
    .maybeSingle();
  if (readError) return { ok: false, status: 500, error: readError.message };
  if (!before) return { ok: false, status: 404, error: "Order not found" };

  const status = before.status as string | null;
  if (!isSelfCollectAddress(before.shipping_address)) {
    return { ok: false, status: 409, error: "Only a Self-collect order is marked as collected. Use Mark as shipped." };
  }
  if (isUnpaidOrderStatus(status)) {
    return { ok: false, status: 409, error: "This order is not paid yet. It can be marked as collected once it is paid." };
  }
  if (!isCollectable({ status, delivered_at: before.delivered_at as string | null })) {
    const why = status === PARTIALLY_REFUNDED ? "already delivered" : (status ?? "unknown");
    return { ok: false, status: 409, error: `This order is ${why}, so it can't be marked as collected.` };
  }
  const now = new Date().toISOString();
  const claim = admin.from("orders").update({ status: "delivered", delivered_at: now }).eq("id", orderId);
  const { data: claimed, error } = await (status === PARTIALLY_REFUNDED
    ? claim.eq("status", PARTIALLY_REFUNDED).is("delivered_at", null)
    : claim.in("status", COLLECTABLE_ORDER_STATUSES as string[])
  ).select("*");
  if (error) return { ok: false, status: 500, error: error.message };
  const row = claimed?.[0] as Record<string, unknown> | undefined;
  if (!row) return { ok: false, status: 409, error: "This order was already marked as collected." };

  await deductOrderStockOrFlag(admin, orderId);

  const location = collectLocationOf(before.shipping_address);
  const { error: timelineError } = await admin.from("order_timeline").insert({
    order_id: orderId,
    event_type: "order_collected",
    message: `Collected by the customer at ${location?.name ?? "the studio"}.`,
    metadata: { delivered_at: now, collect_location_id: location?.id ?? null },
  });
  if (timelineError) {
    console.error(`[fulfilment] Could not note the collection on ${orderId}:`, timelineError.message);
    await admin.from("orders").update({ needs_attention: true }).eq("id", orderId);
    return { ok: true, row: { ...row, needs_attention: true } };
  }

  return { ok: true, row };
}

export async function markOrderShippedByCourier(
  admin: SupabaseClient,
  orderId: string,
  input: {
    courierStatus: string;
    courierName?: string | null;
    trackingNumber?: string | null;
    trackingUrl?: string | null;
    shipmentId: string;
  },
): Promise<boolean> {
  const { data: claimed, error } = await admin
    .from("orders")
    .update({ shipped_at: new Date().toISOString() })
    .eq("id", orderId)
    .in("status", ["confirmed", "processing"])
    .is("shipped_at", null)
    .select("id");
  if (error) throw new Error(error.message);
  if (!claimed?.length) return false;

  const result = await markOrderShipped(admin, orderId, {
    trackingNumber: input.trackingNumber,
    trackingUrl: input.trackingUrl,
    extra: { shipping_tracking_status: input.courierStatus },
    message: `Collected by ${input.courierName ?? "the courier"}${
      input.trackingNumber ? `. Tracking: ${input.trackingNumber}` : ""
    }`,
    metadata: { source: "easyship", easyship_shipment_id: input.shipmentId, courier_status: input.courierStatus },
  });
  if (!result.ok) {
    await admin.from("orders").update({ shipped_at: null }).eq("id", orderId);
    throw new Error(result.error);
  }
  return true;
}

export async function markOrderDeliveredByCourier(
  admin: SupabaseClient,
  orderId: string,
  courierStatus: string,
): Promise<boolean> {
  const now = new Date().toISOString();
  const { data, error } = await admin
    .from("orders")
    .update({ status: "delivered", delivered_at: now, shipping_tracking_status: courierStatus })
    .eq("id", orderId)
    .in("status", ["confirmed", "processing", "shipped"])
    .is("delivered_at", null)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) return false;

  await admin.from("order_timeline").insert({
    order_id: orderId,
    event_type: "order_delivered",
    message: "Delivered — confirmed by the courier via Easyship.",
    metadata: { delivered_at: now, source: "easyship", courier_status: courierStatus },
  });
  return true;
}
