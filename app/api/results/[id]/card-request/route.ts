import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { getEmailTransport } from "@/lib/email";
import { loadEmailCopy } from "@/lib/email/copy-store";
import { RESULT_EMAIL_COPY, renderCardRequestEmail } from "@/lib/email/results";
import { getDefaultFromAddress } from "@/lib/email/transport";
import { cardRequestExpiry, cardRequestPath, isAwaitingCard } from "@/lib/results/awaiting-card";
import { cardHoldLines } from "@/lib/results/card-hold-lines";
import { renewCardRequest } from "@/lib/results/card-request-expire";
import { heldResultLabel } from "@/lib/results/hold-authorised";
import { currentStaff, recordResultWork } from "@/lib/results/staff-work-record";
import { getPublicOrigin } from "@/lib/site-url";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COLUMNS =
  "id, status, payment_intent_id, authorized_amount, currency, customer_email, access_token, product_type, suggested_size, suggested_tier, suggested_length, paired_build_id, updated_at";

async function buildsAskedForCard(admin: ReturnType<typeof supabaseAdmin>, anchorId: string, paired: boolean) {
  if (!paired) return [anchorId];
  try {
    const { data, error } = await admin.from("mp_config_responses").select(COLUMNS).eq("paired_build_id", anchorId);
    if (error) return [anchorId];
    return [anchorId, (data ?? []).find((r) => r.id !== anchorId && isAwaitingCard(r))?.id];
  } catch {
    return [anchorId];
  }
}

const expiryDate = (at: Date) =>
  new Intl.DateTimeFormat("en-SG", { timeZone: "Asia/Singapore", day: "numeric", month: "long", year: "numeric" }).format(at);

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("results-edit");
  if (denied) return denied;

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const admin = supabaseAdmin();
  const { data: opened, error } = await admin.from("mp_config_responses").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!opened) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const anchorId = opened.paired_build_id ?? opened.id;
  const { data: anchor } =
    anchorId === opened.id
      ? { data: opened }
      : await admin.from("mp_config_responses").select(COLUMNS).eq("id", anchorId).maybeSingle();
  if (!anchor || !isAwaitingCard(anchor) || !anchor.access_token) {
    return NextResponse.json({ error: "This Result is not waiting for a card." }, { status: 409 });
  }
  const now = new Date();
  try {
    await renewCardRequest(admin, anchorId, now);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not renew the link" }, { status: 500 });
  }
  await recordResultWork({
    ctx: await currentStaff(),
    resultIds: await buildsAskedForCard(admin, anchorId, anchor.paired_build_id != null),
    action: "result.card_request",
    after: { sent_to: null, link_copied: true },
  });
  return NextResponse.json({
    ok: true,
    url: `${getPublicOrigin(req)}${cardRequestPath(anchorId, anchor.access_token)}`,
    expiresAt: cardRequestExpiry(now.toISOString()).toISOString(),
    email: anchor.customer_email,
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("results-edit");
  if (denied) return denied;

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const admin = supabaseAdmin();
  const { data: opened, error } = await admin.from("mp_config_responses").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!opened) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const anchorId = opened.paired_build_id ?? opened.id;
  const { data: family, error: familyError } =
    opened.paired_build_id == null
      ? { data: [opened], error: null }
      : await admin.from("mp_config_responses").select(COLUMNS).eq("paired_build_id", anchorId);
  if (familyError) return NextResponse.json({ error: familyError.message }, { status: 500 });
  const anchor = (family ?? []).find((r) => r.id === anchorId);
  if (!anchor || !isAwaitingCard(anchor)) {
    return NextResponse.json({ error: "This Result is not waiting for a card." }, { status: 409 });
  }
  if (!anchor.customer_email || !anchor.access_token) {
    return NextResponse.json({ error: "This Result has no customer email or link." }, { status: 400 });
  }

  const now = new Date();
  try {
    await renewCardRequest(admin, anchorId, now);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not renew the link" }, { status: 500 });
  }
  anchor.updated_at = now.toISOString();

  const companion = (family ?? []).find((r) => r.id !== anchorId && isAwaitingCard(r)) ?? null;
  const recordRenewal = async (sentTo: string | null) =>
    recordResultWork({
      ctx: await currentStaff(),
      resultIds: [anchorId, companion?.id],
      action: "result.card_request",
      after: { sent_to: sentTo, resent: true },
    });
  const label = heldResultLabel(anchor);
  try {
    const copy = await loadEmailCopy(RESULT_EMAIL_COPY.card_request);
    await getEmailTransport().send({
      to: anchor.customer_email,
      from: getDefaultFromAddress(),
      ...renderCardRequestEmail(
        {
          origin: getPublicOrigin(req),
          resultId: anchorId,
          accessToken: anchor.access_token,
          productType: anchor.product_type === "bolster" ? "bolster" : "pillow",
          label: companion?.suggested_length ? `${label} + Mbolster ${companion.suggested_length}` : label,
          amount: cardHoldLines(anchor, companion).total,
          currency: anchor.currency ?? "SGD",
          expiresOn: expiryDate(cardRequestExpiry(anchor.updated_at)),
        },
        copy,
      ),
    });
  } catch (e) {
    console.error(`[results/card-request] email failed for ${anchorId}`, e);
    await recordRenewal(null);
    return NextResponse.json({ error: "The email could not be sent. Copy the link instead." }, { status: 502 });
  }
  await recordRenewal(anchor.customer_email);
  return NextResponse.json({ ok: true, sentTo: anchor.customer_email });
}
