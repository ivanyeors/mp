import type { SupabaseClient } from "@supabase/supabase-js";
import { buildOrderEmailData, sendOrderEmail } from "@/lib/email";
import { invoiceFileName, loadInvoice, renderInvoicePdf } from "./index";

export type SendInvoiceOutcome = { ok: true; sentTo: string } | { ok: false; status: number; error: string };

const RECEIPT_COLUMNS =
  "order_number, email, currency, subtotal, shipping_amount, tax_amount, discount_amount, total, points_spent, shipping_address, order_items(product_title, variant_title, quantity, total_price, kind)";

export const INVOICE_SEND_ACTION = "order.invoice_send";
export const RESEND_AFTER_MS = 60_000;

async function lastSentAt(admin: SupabaseClient, orderId: string): Promise<number | null> {
  const { data, error } = await admin
    .from("admin_audit_log")
    .select("created_at")
    .eq("action", INVOICE_SEND_ACTION)
    .eq("entity_type", "order")
    .eq("entity_id", orderId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? Date.parse((data as { created_at: string }).created_at) : null;
}

const LOCK_BUCKET = "invoice-send-lock";
const JUST_SENT = "This invoice was just sent. Wait a minute before sending it again.";

function lockSlots(orderId: string, now: Date) {
  const slot = Math.floor(now.getTime() / RESEND_AFTER_MS) * RESEND_AFTER_MS;
  return [slot, slot + RESEND_AFTER_MS].map((start) => ({
    bucket: LOCK_BUCKET,
    key: orderId,
    window_start: new Date(start).toISOString(),
    hits: 1,
  }));
}

async function claimSend(admin: SupabaseClient, orderId: string, now: Date): Promise<(() => Promise<void>) | null> {
  const slots = lockSlots(orderId, now);
  const { error } = await admin.from("rate_limit_hits").insert(slots);
  if (error?.code === "23505") return null;
  if (error) throw new Error(error.message);
  return async () => {
    const { error: releaseError } = await admin
      .from("rate_limit_hits")
      .delete()
      .eq("bucket", LOCK_BUCKET)
      .eq("key", orderId)
      .in(
        "window_start",
        slots.map((s) => s.window_start),
      );
    if (releaseError) console.error(`[invoice] Could not release the send lock for order ${orderId}:`, releaseError.message);
  };
}

export async function sendInvoiceEmail(
  admin: SupabaseClient,
  orderId: string,
  recordSent: (sentTo: string) => Promise<boolean>,
  now: Date = new Date(),
): Promise<SendInvoiceOutcome> {
  const loaded = await loadInvoice(admin, orderId);
  if (!loaded.ok) return loaded;
  const release = await claimSend(admin, orderId, now);
  if (!release) return { ok: false, status: 429, error: JUST_SENT };
  try {
    const last = await lastSentAt(admin, orderId);
    if (last !== null && now.getTime() - last < RESEND_AFTER_MS) {
      await release();
      return { ok: false, status: 429, error: JUST_SENT };
    }
    const { data: order, error } = await admin.from("orders").select(RECEIPT_COLUMNS).eq("id", orderId).single();
    if (error || !order) throw new Error(error?.message ?? "Order not found");
    const pdf = await renderInvoicePdf(loaded.invoice);
    await sendOrderEmail("payment_receipt", loaded.email, buildOrderEmailData(order as Parameters<typeof buildOrderEmailData>[0]), {
      attachments: [{ filename: invoiceFileName(loaded.invoice), content: pdf }],
    });
  } catch (err) {
    await release();
    throw err;
  }
  if (await recordSent(loaded.email)) await release();
  else console.error(`[invoice] Sent the invoice for order ${orderId} but could not write the Audit Log; the send lock stays until it lapses.`);
  return { ok: true, sentTo: loaded.email };
}
