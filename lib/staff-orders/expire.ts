import type { SupabaseClient } from "@supabase/supabase-js";

import { addOrderTimelineEvent } from "@/lib/ecommerce/orders";
import { closeOpenCheckout } from "@/lib/stripe/close-checkout";
import { releaseCancelledOrderPoints } from "@/lib/staff-orders/points";

export type ExpireSummary = { ok: true; cancelled: number; skipped: number } | { ok: false; error: string };

const BATCH = 200;
const MAX_PAGES = 5;

type Expired = { id: string; status: string; stripe_session_id: string | null };

export async function expireStaffOrderLinks(admin: SupabaseClient, now: Date = new Date()): Promise<ExpireSummary> {
  try {
    let cancelled = 0;
    let stillWaiting = 0;
    let lostRace = 0;
    let attempted = 0;
    for (let page = 0; page < MAX_PAGES && attempted < BATCH; page++) {
      const { data: links, error } = await admin
        .from("order_payment_links")
        .select("order_id, orders!inner(id, status, stripe_session_id)")
        .lt("expires_at", now.toISOString())
        .is("orders.paid_at", null)
        .in("orders.status", ["pending", "payment_failed"])
        .order("expires_at", { ascending: true })
        .order("order_id", { ascending: true })
        .range(stillWaiting, stillWaiting + BATCH - 1);
      if (error) throw new Error(error.message);
      const orders = (links ?? []).map((l) => (l as unknown as { orders: Expired }).orders);

      for (const order of orders) {
        const closed = await closeOpenCheckout(order.stripe_session_id);
        if (closed !== "closed") {
          stillWaiting++;
          continue;
        }
        attempted++;
        const { data: done } = await admin
          .from("orders")
          .update({ status: "cancelled", cancelled_at: now.toISOString() })
          .eq("id", order.id)
          .is("paid_at", null)
          .in("status", ["pending", "payment_failed"])
          .select("id");
        if (!done?.length) {
          lostRace++;
          continue;
        }
        cancelled++;
        await releaseCancelledOrderPoints(admin, order.id);
        await addOrderTimelineEvent(order.id, "payment_link_expired", "Payment link expired unpaid — order cancelled").catch(
          () => undefined,
        );
      }
      if (orders.length < BATCH) break;
    }
    return { ok: true, cancelled, skipped: stillWaiting + lostRace };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "staff order link sweep failed" };
  }
}
