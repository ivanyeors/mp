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

export async function sendInvoiceEmail(
  admin: SupabaseClient,
  orderId: string,
  now: Date = new Date(),
): Promise<SendInvoiceOutcome> {
  const loaded = await loadInvoice(admin, orderId);
  if (!loaded.ok) return loaded;
  const last = await lastSentAt(admin, orderId);
  if (last !== null && now.getTime() - last < RESEND_AFTER_MS) {
    return { ok: false, status: 429, error: "This invoice was just sent. Wait a minute before sending it again." };
  }
  const { data: order, error } = await admin.from("orders").select(RECEIPT_COLUMNS).eq("id", orderId).single();
  if (error || !order) return { ok: false, status: 500, error: error?.message ?? "Order not found" };
  const pdf = await renderInvoicePdf(loaded.invoice);
  await sendOrderEmail("payment_receipt", loaded.email, buildOrderEmailData(order as Parameters<typeof buildOrderEmailData>[0]), {
    attachments: [{ filename: invoiceFileName(loaded.invoice), content: pdf }],
  });
  return { ok: true, sentTo: loaded.email };
}
