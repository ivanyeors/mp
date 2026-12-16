import { NextResponse } from "next/server";
import { invoicePdfResponse, loadInvoice, renderInvoicePdf } from "@/lib/invoice";
import { clientIp, tooManyRequests } from "@/lib/rate-limit";
import { loadPayLinkByToken } from "@/lib/staff-orders/link";
import { isPayLinkToken } from "@/lib/staff-orders/shared";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOT_FOUND = "This invoice doesn't exist.";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isPayLinkToken(token)) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });

  const limited = await tooManyRequests([
    { bucket: "pay-invoice-ip", key: clientIp(req), windowMs: 10 * 60_000, max: 30 },
  ]);
  if (limited) return limited;

  try {
    const admin = supabaseAdmin();
    const link = await loadPayLinkByToken(admin, token);
    if (!link) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });
    if (!link.order.paid_at) {
      return NextResponse.json({ error: "This order is not paid yet, so it has no invoice." }, { status: 409 });
    }
    const loaded = await loadInvoice(admin, link.order.id);
    if (!loaded.ok) return NextResponse.json({ error: loaded.error }, { status: loaded.status });
    return invoicePdfResponse(loaded.invoice, await renderInvoicePdf(loaded.invoice));
  } catch (err) {
    console.error("[pay] Could not make the invoice:", err);
    return NextResponse.json({ error: "We couldn't make your invoice. Please try again." }, { status: 500 });
  }
}
