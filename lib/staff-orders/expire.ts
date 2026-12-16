import type { SupabaseClient } from "@supabase/supabase-js";

import { addOrderTimelineEvent } from "@/lib/ecommerce/orders";
import { closeOpenCheckout } from "@/lib/stripe/close-checkout";
import { releaseCancelledOrderPoints } from "@/lib/staff-orders/points";

export type ExpireSummary = { ok: true; cancelled: number; skipped: number } | { ok: false; error: string };

const BATCH = 200;

export async function expireStaffOrderLinks(admin: SupabaseClient, now: Date = new Date()): Promise<ExpireSummary> {
  try {
    const { data: links, error } = await admin
      .from("order_payment_links")
      .select("order_id, orders!inner(id, stripe_session_id)")
      .lt("expires_at", now.toISOString())
      .is("orders.paid_at", null)
      .in("orders.status", ["pending", "payment_failed"])
      .order("expires_at", { ascending: true })
      .limit(BATCH);
    if (error) throw new Error(error.message);
    const orders = (links ?? []).map((l) => (l as unknown as { orders: { id: string; stripe_session_id: string | null } }).orders);

    let cancelled = 0;
    let skipped = 0;
    for (const order of orders ?? []) {
      const closed = await closeOpenCheckout(order.stripe_session_id as string | null);
      if (closed !== "closed") {
        skipped++;
        continue;
      }
      const { data: done } = await admin
        .from("orders")
        .update({ status: "cancelled", cancelled_at: now.toISOString() })
        .eq("id", order.id)
        .is("paid_at", null)
        .in("status", ["pending", "payment_failed"])
        .select("id");
      if (!done?.length) {
        skipped++;
        continue;
      }
      cancelled++;
      await releaseCancelledOrderPoints(admin, order.id as string);
      await addOrderTimelineEvent(
        order.id as string,
        "payment_link_expired",
        "Payment link expired unpaid — order cancelled",
      ).catch(() => undefined);
    }
    return { ok: true, cancelled, skipped };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "staff order link sweep failed" };
  }
}
