import type { SupabaseClient } from "@supabase/supabase-js";
import { sendOrderConfirmedEmails } from "@/lib/email";
import { invoiceAttachment } from "./index";

export function sendPaidOrderEmails(
  orderId: string,
  order: Parameters<typeof sendOrderConfirmedEmails>[1],
  admin?: SupabaseClient,
): Promise<void> {
  return sendOrderConfirmedEmails(orderId, order, admin, (client) => invoiceAttachment(client, orderId));
}
