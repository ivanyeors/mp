import type { SupabaseClient } from "@supabase/supabase-js";
import { buildOrderEmailData, sendOrderEmail } from "@/lib/email";
import { invoiceFileName, loadInvoice, renderInvoicePdf } from "./index";

export type SendInvoiceOutcome = { ok: true; sentTo: string } | { ok: false; status: number; error: string };

const RECEIPT_COLUMNS =
  "order_number, email, currency, subtotal, shipping_amount, tax_amount, discount_amount, total, points_spent, shipping_address, order_items(product_title, variant_title, quantity, total_price, kind)";

export async function sendInvoiceEmail(admin: SupabaseClient, orderId: string): Promise<SendInvoiceOutcome> {
  const loaded = await loadInvoice(admin, orderId);
  if (!loaded.ok) return loaded;
  const { data: order, error } = await admin.from("orders").select(RECEIPT_COLUMNS).eq("id", orderId).single();
  if (error || !order) return { ok: false, status: 500, error: error?.message ?? "Order not found" };
  const pdf = await renderInvoicePdf(loaded.invoice);
  await sendOrderEmail("payment_receipt", loaded.email, buildOrderEmailData(order as Parameters<typeof buildOrderEmailData>[0]), {
    attachments: [{ filename: invoiceFileName(loaded.invoice), content: pdf }],
  });
  return { ok: true, sentTo: loaded.email };
}
