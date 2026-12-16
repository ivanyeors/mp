import { NextResponse } from "next/server";
import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { invoicePdfResponse, loadInvoice, renderInvoicePdf } from "@/lib/invoice";
import { sendInvoiceEmail } from "@/lib/invoice/send";
import { tooManyRequests } from "@/lib/rate-limit";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RESEND_AFTER_MS = 60_000;

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("orders");
  if (denied) return denied;

  const { id } = await params;
  try {
    const loaded = await loadInvoice(supabaseAdmin(), id);
    if (!loaded.ok) return NextResponse.json({ error: loaded.error }, { status: loaded.status });
    return invoicePdfResponse(loaded.invoice, await renderInvoicePdf(loaded.invoice));
  } catch (err) {
    console.error(`[invoice] Could not make the invoice for order ${id}:`, err);
    return NextResponse.json({ error: `Could not make the invoice: ${errorText(err)}` }, { status: 500 });
  }
}

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("orders");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const limited = await tooManyRequests(
    [{ bucket: "invoice-send", key: id, windowMs: RESEND_AFTER_MS, max: 1 }],
    "This invoice was just sent. Wait a minute before sending it again.",
  );
  if (limited) return limited;

  const outcome = await sendInvoiceEmail(supabaseAdmin(), id).catch((err: unknown) => {
    console.error(`[invoice] Could not send the invoice for order ${id}:`, err);
    return { ok: false as const, status: 500, error: `Could not send the invoice: ${errorText(err)}` };
  });
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });

  await recordAdminAction({
    actor: { userId: ctx.userId, email: ctx.email, memberId: ctx.memberId },
    action: "order.invoice_send",
    entityType: "order",
    entityId: id,
    after: { sent_to: outcome.sentTo },
  });

  return NextResponse.json({ ok: true, sent_to: outcome.sentTo });
}
