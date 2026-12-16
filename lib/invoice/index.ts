import { existsSync } from "node:fs";
import { renderToBuffer } from "@react-pdf/renderer";
import type { SupabaseClient } from "@supabase/supabase-js";
import { invoiceDocument } from "./document";
import { INVOICE_FONT_PATH } from "./font";
import {
  INVOICE_ITEM_COLUMNS,
  INVOICE_ORDER_COLUMNS,
  invoiceFileName,
  invoiceOf,
  type Invoice,
  type InvoiceCustomer,
  type InvoiceOrder,
  type InvoiceOrderItem,
} from "./model";

export type { Invoice } from "./model";
export { invoiceFileName, invoiceOf } from "./model";

export type LoadedInvoice =
  | { ok: true; invoice: Invoice; email: string }
  | { ok: false; status: 404 | 409; error: string };

export async function loadInvoice(admin: SupabaseClient, orderId: string): Promise<LoadedInvoice> {
  const [{ data: order, error: orderError }, { data: items, error: itemsError }] = await Promise.all([
    admin.from("orders").select(INVOICE_ORDER_COLUMNS).eq("id", orderId).maybeSingle(),
    admin.from("order_items").select(INVOICE_ITEM_COLUMNS).eq("order_id", orderId).order("created_at"),
  ]);
  if (orderError) throw new Error(orderError.message);
  if (itemsError) throw new Error(itemsError.message);
  if (!order) return { ok: false, status: 404, error: "Order not found" };
  const row = order as unknown as InvoiceOrder & { customer_id: string | null };
  const { data: customer } = row.customer_id
    ? await admin.from("customers").select("first_name, last_name").eq("id", row.customer_id).maybeSingle()
    : { data: null };
  const invoice = invoiceOf(row, (items ?? []) as InvoiceOrderItem[], customer as InvoiceCustomer);
  if (!invoice) return { ok: false, status: 409, error: "This order is not paid, so it has no invoice yet." };
  return { ok: true, invoice, email: row.email };
}

export async function renderInvoicePdf(invoice: Invoice, chineseFont: string = INVOICE_FONT_PATH): Promise<Buffer> {
  if (!existsSync(chineseFont)) {
    console.error(`[invoice] The Chinese font is missing at ${chineseFont}; Chinese text will not print.`);
    return renderToBuffer(invoiceDocument(invoice, null));
  }
  try {
    return await renderToBuffer(invoiceDocument(invoice, chineseFont));
  } catch (err) {
    console.error("[invoice] Rendering with the Chinese font failed; trying without it:", err);
    return renderToBuffer(invoiceDocument(invoice, null));
  }
}

export function invoicePdfResponse(invoice: Invoice, pdf: Buffer, disposition: "inline" | "attachment" = "inline"): Response {
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${invoiceFileName(invoice)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

export async function invoiceAttachment(
  admin: SupabaseClient,
  orderId: string,
): Promise<Array<{ filename: string; content: Buffer }>> {
  try {
    const loaded = await loadInvoice(admin, orderId);
    if (!loaded.ok) {
      console.error(`[invoice] No invoice for order ${orderId}: ${loaded.error}`);
      return [];
    }
    return [{ filename: invoiceFileName(loaded.invoice), content: await renderInvoicePdf(loaded.invoice) }];
  } catch (err) {
    console.error(`[invoice] Could not render the invoice for order ${orderId}:`, err);
    return [];
  }
}
