import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getEmailTransport } from "@/lib/email";
import { loadEmailCopy } from "@/lib/email/copy-store";
import {
  RESULT_EMAIL_COPY,
  renderResultAssignedEmail,
  renderResultUpdatedEmail,
  statusUrl,
} from "@/lib/email/results";
import { getDefaultFromAddress } from "@/lib/email/transport";
import { transitionResult } from "@/lib/result-lifecycle";
import { ASSIGNED_BUILD_COLUMNS, loadAssignedBuild } from "@/lib/results/assigned-build";
import { discountRowOf } from "@/lib/results/discount";
import { assignKeepsDropped, awaitsPaymentRequest } from "@/lib/results/dropped-assignment";
import { needsCustomerFinish } from "@/lib/results/needs-customer-finish";
import { pickPartner } from "@/lib/results/paired-build";
import { getPublicOrigin } from "@/lib/site-url";
import { supabaseAdmin } from "@/lib/supabase/server";

type Admin = ReturnType<typeof supabaseAdmin>;

const ROW_COLUMNS = `${ASSIGNED_BUILD_COLUMNS}, status, source, authorized_amount, payment_intent_id, final_amount, customer_email, access_token, order_id, coupon_code, created_at, topup_paid_at, assigned_at` as const;

const buildName = (r: { product_type: string | null }) => (r.product_type === "bolster" ? "Mbolster" : "Mpillow");

const pairLine = (r: {
  product_type: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
}) =>
  r.product_type === "bolster"
    ? `Mbolster ${r.assigned_length ?? ""}`.trim()
    : `Mpillow ${r.assigned_size ?? ""} · ${r.assigned_tier ?? ""}`.trim();

type Refusal = { ok: false; status: number; error: string };

async function moveOutOfDropped(
  admin: Admin,
  row: { id: string; paired_build_id: string | null; filling_template_id: number | null; payment_intent_id: string | null; assigned_at: string | null },
  total: number,
): Promise<{ ok: true; paired: { label: string; total: number } | null } | Refusal> {
  const life = transitionResult(
    { status: "held", filling_template_id: row.filling_template_id, payment_intent_id: row.payment_intent_id },
    { action: "request_payment" },
  );
  if (!life.ok) return { ok: false, status: 400, error: life.error };

  const { data: others, error: othersErr } = row.paired_build_id
    ? await admin.from("mp_config_responses").select(ROW_COLUMNS).eq("paired_build_id", row.paired_build_id).neq("id", row.id)
    : { data: [], error: null };
  if (othersErr) return { ok: false, status: 500, error: othersErr.message };

  const movers: Array<{ id: string; total: number; assigned_at: string | null }> = [{ id: row.id, total, assigned_at: row.assigned_at }];
  for (const other of others ?? []) {
    if (other.status !== "held") continue;
    if (!awaitsPaymentRequest(other)) {
      return { ok: false, status: 409, error: `Save the ${buildName(other)}'s assignment first. Both builds go to the customer together.` };
    }
    const build = await loadAssignedBuild(admin, other);
    if (!build.ok) return { ok: false, status: 400, error: `${buildName(other)}: ${build.error}` };
    movers.push({ id: other.id, total: build.pricing.total, assigned_at: other.assigned_at });
  }

  for (const m of movers) {
    const { data: priced, error: priceErr } = await admin
      .from("mp_config_responses")
      .update({ final_amount: m.total })
      .eq("id", m.id)
      .eq("status", "held")
      .is("order_id", null)
      .select("id");
    if (priceErr) return { ok: false, status: 500, error: priceErr.message };
    if (!priced?.length) return { ok: false, status: 409, error: "This Result moved on — reload it before requesting payment" };
  }

  const ids = movers.map((m) => m.id);
  const { data: claimed, error: claimErr } = await admin
    .from("mp_config_responses")
    .update({ status: life.status, assigned_at: new Date().toISOString() })
    .in("id", ids)
    .eq("status", "held")
    .is("order_id", null)
    .is("payment_intent_id", null)
    .select("id");
  if (claimErr) return { ok: false, status: 500, error: claimErr.message };
  if (claimed?.length !== ids.length) {
    const byId = new Map(movers.map((m) => [m.id, m]));
    for (const c of claimed ?? []) {
      await admin
        .from("mp_config_responses")
        .update({ status: "held", assigned_at: byId.get(c.id)?.assigned_at ?? null })
        .eq("id", c.id)
        .eq("status", life.status);
    }
    return { ok: false, status: 409, error: "This Result moved on — reload it before requesting payment" };
  }

  const partner = pickPartner(others ?? [], row.id);
  const partnerTotal = partner
    ? (movers.find((m) => m.id === partner.id)?.total ?? (partner.status === "assigned" && partner.final_amount != null ? Number(partner.final_amount) : null))
    : null;
  return { ok: true, paired: partner && partnerTotal != null ? { label: pairLine(partner), total: partnerTotal } : null };
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin("results");
  if (denied) return denied;

  const { id } = await params;
  const admin = supabaseAdmin();
  const origin = getPublicOrigin(req);

  const { data: row, error: loadErr } = await admin
    .from("mp_config_responses")
    .select(ROW_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 });
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const fromDropped = row.status === "held" && assignKeepsDropped(row);
  if (fromDropped && row.topup_paid_at) {
    return NextResponse.json(
      { error: "A Balance payment was already paid on this Result. Check it in Stripe before asking for payment again." },
      { status: 409 },
    );
  }
  if (row.status !== "assigned" && !(fromDropped && awaitsPaymentRequest(row))) {
    return NextResponse.json(
      { error: `Save the assignment first (status is ${row.status ?? "unknown"})` },
      { status: 400 },
    );
  }
  if (!row.access_token) {
    return NextResponse.json(
      { error: "Result has no customer link" },
      { status: 400 },
    );
  }

  const build = await loadAssignedBuild(admin, row);
  if (!build.ok) return NextResponse.json({ error: build.error }, { status: 400 });

  let repriced: "unchanged" | "updated" | "skipped" = "unchanged";
  const storedFinal = row.final_amount != null ? Number(row.final_amount) : null;
  let paired: { label: string; total: number } | null = null;
  if (fromDropped) {
    const moved = await moveOutOfDropped(admin, row, build.pricing.total);
    if (!moved.ok) return NextResponse.json({ error: moved.error }, { status: moved.status });
    paired = moved.paired;
  } else if (storedFinal == null || Math.abs(storedFinal - build.pricing.total) >= 0.005) {
    const { data: updated, error: priceErr } = await admin
      .from("mp_config_responses")
      .update({ final_amount: build.pricing.total })
      .eq("id", id)
      .eq("status", "assigned")
      .is("order_id", null)
      .select("id");
    if (priceErr) return NextResponse.json({ error: priceErr.message }, { status: 500 });
    repriced = updated?.length ? "updated" : "skipped";
    if (repriced === "skipped") {
      return NextResponse.json(
        { error: "This Result moved on — reload it before requesting payment again" },
        { status: 409 },
      );
    }
  }

  const label = (itemId: number) => build.nameByItem.get(itemId) ?? `Item #${itemId}`;
  const fillingSummary = build.lines
    .filter((l) => l.role === "filling")
    .map((l) => `${label(l.item_id)} ×${l.quantity}`);
  const preferences = build.lines
    .filter((l) => l.role === "preference")
    .map((l) => `${l.category}: ${label(l.item_id)}`);
  const addons = build.lines
    .filter((l) => l.role === "addon")
    .map((l) => `${label(l.item_id)} ×${l.quantity}`);

  const linkId = fromDropped ? (row.paired_build_id ?? id) : id;
  const link = statusUrl(origin, linkId, row.access_token);

  const spec = {
    origin,
    resultId: linkId,
    accessToken: row.access_token,
    productType: row.product_type ?? "pillow",
    size: row.assigned_size,
    tier: row.assigned_tier,
    length: row.assigned_length,
    fillingSummary,
    preferences,
    addons,
    pricing: {
      subtotal: build.pricing.subtotal,
      discount: discountRowOf(row.coupon_code, row.coupon_terms, build.pricing.discount),
      services: build.serviceLines.map((l) => ({ label: l.label, amount: l.msrp })),
      shipping: build.pricing.shipping,
      tax: build.pricing.tax,
      total: build.pricing.total,
      currency: row.currency ?? "SGD",
      authorized: row.authorized_amount != null && row.payment_intent_id ? Number(row.authorized_amount) : null,
    },
  };

  const needsFinish = needsCustomerFinish(row);
  const rendered =
    repriced === "updated" && !needsFinish
      ? renderResultUpdatedEmail({ ...spec, previousTotal: storedFinal }, await loadEmailCopy(RESULT_EMAIL_COPY.updated))
      : renderResultAssignedEmail({ ...spec, needsFinish, paired }, await loadEmailCopy(RESULT_EMAIL_COPY.assigned));

  let emailStatus: "sent" | "failed" | "skipped" = "skipped";
  if (row.customer_email) {
    try {
      await getEmailTransport().send({
        to: row.customer_email,
        from: getDefaultFromAddress(),
        ...rendered,
      });
      emailStatus = "sent";
    } catch (e) {
      console.error("Result payment request email failed", e);
      emailStatus = "failed";
    }
  }

  return NextResponse.json({
    ok: true,
    emailStatus,
    statusUrl: link,
    repriced,
    emailTemplate: repriced === "updated" && !needsFinish ? "updated" : "assigned",
    finalAmount: build.pricing.total,
    currency: row.currency ?? "SGD",
    status: "assigned",
    movedFromDropped: fromDropped,
  });
}
