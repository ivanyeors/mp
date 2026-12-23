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
import { preferenceRoleOf } from "@/lib/build-assembly";
import { ASSIGNED_BUILD_COLUMNS, loadAssignedBuild, type AssignedBuildOk } from "@/lib/results/assigned-build";
import { withDiscountLabel } from "@/lib/pricing/addon-lines";
import { discountRowOf } from "@/lib/results/discount";
import { assignKeepsDropped, awaitsPaymentRequest } from "@/lib/results/dropped-assignment";
import { needsCustomerFinish } from "@/lib/results/needs-customer-finish";
import { currentStaff, recordResultWork } from "@/lib/results/staff-work-record";
import { holdAtAccept, isCompanion, pickPartner } from "@/lib/results/paired-build";
import { getPublicOrigin } from "@/lib/site-url";
import { supabaseAdmin } from "@/lib/supabase/server";
import { madeOfLabel } from "@/lib/spatial-fillings/filling-groups";

type Admin = ReturnType<typeof supabaseAdmin>;

const ROW_COLUMNS = `${ASSIGNED_BUILD_COLUMNS}, status, source, authorized_amount, payment_intent_id, final_amount, customer_email, access_token, order_id, coupon_code, created_at, topup_paid_at, assigned_at, updated_at` as const;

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

async function waitingPartner(
  admin: Admin,
  row: {
    id: string;
    status: string | null;
    paired_build_id: string | null;
    authorized_amount: number | string | null;
    payment_intent_id: string | null;
  },
) {
  if (!row.paired_build_id) return { ok: true as const, paired: null, partnerId: null, hold: holdAtAccept(row, []) };
  const { data: others, error } = await admin
    .from("mp_config_responses")
    .select(ROW_COLUMNS)
    .eq("paired_build_id", row.paired_build_id)
    .neq("id", row.id);
  if (error) return { ok: false as const, status: 500, error: error.message };
  const partner = pickPartner(others ?? [], row.id);
  const members = [row, ...(others ?? [])];
  const acceptsOn = isCompanion(row) ? members.find((m) => m.id === row.paired_build_id) : row;
  const hold = acceptsOn ? holdAtAccept(acceptsOn, members) : null;
  if (partner?.status === "held") {
    const name = buildName(partner);
    return {
      ok: false as const,
      status: 409,
      error: awaitsPaymentRequest(partner)
        ? `The ${name} is still in Dropped. Press Request payment on the ${name} to send both builds together.`
        : `Save the ${name}'s assignment first. Both builds go to the customer together.`,
    };
  }
  const paired =
    partner?.status === "assigned" && partner.final_amount != null
      ? { label: pairLine(partner), total: Number(partner.final_amount) }
      : null;
  return { ok: true as const, paired, partnerId: paired ? (partner?.id ?? null) : null, hold };
}

function shortagesOf(row: { source: string | null; shipping_address: unknown }, build: AssignedBuildOk) {
  if (!needsCustomerFinish(row)) return build.shortages;
  const chosenLater = new Set(
    build.lines.filter((l) => l.role === "composed" && preferenceRoleOf(l.category ?? "")).map((l) => l.item_id),
  );
  return build.shortages.filter((s) => !chosenLater.has(s.item_id));
}

function stockRefusal(shortages: ReturnType<typeof shortagesOf>): Refusal | null {
  if (shortages.length === 0) return null;
  const detail = shortages.map((s) => `${s.name}: need ${s.needed}, have ${s.available}`).join("; ");
  return { ok: false, status: 409, error: `Insufficient stock to request payment: ${detail}` };
}

async function moveOutOfDropped(
  admin: Admin,
  row: {
    id: string;
    source: string | null;
    shipping_address: unknown;
    paired_build_id: string | null;
    filling_template_id: number | null;
    payment_intent_id: string | null;
    assigned_at: string | null;
    final_amount: number | string | null;
    updated_at: string | null;
  },
  build: AssignedBuildOk,
): Promise<{ ok: true; paired: { label: string; total: number } | null; saved: number; sent: number; movedIds: string[] } | Refusal> {
  const total = build.pricing.total;
  const shortages = [...shortagesOf(row, build)];
  const life = transitionResult(
    { status: "held", filling_template_id: row.filling_template_id, payment_intent_id: row.payment_intent_id },
    { action: "request_payment" },
  );
  if (!life.ok) return { ok: false, status: 400, error: life.error };

  const { data: others, error: othersErr } = row.paired_build_id
    ? await admin.from("mp_config_responses").select(ROW_COLUMNS).eq("paired_build_id", row.paired_build_id).neq("id", row.id)
    : { data: [], error: null };
  if (othersErr) return { ok: false, status: 500, error: othersErr.message };

  type Mover = { id: string; total: number; assigned_at: string | null; final_amount: number | string | null; priced_at: string | null };
  const movers: Mover[] = [{ id: row.id, total, assigned_at: row.assigned_at, final_amount: row.final_amount, priced_at: row.updated_at }];
  for (const other of others ?? []) {
    if (other.status !== "held") continue;
    if (!awaitsPaymentRequest(other)) {
      return { ok: false, status: 409, error: `Save the ${buildName(other)}'s assignment first. Both builds go to the customer together.` };
    }
    const otherBuild = await loadAssignedBuild(admin, other);
    if (!otherBuild.ok) return { ok: false, status: 400, error: `${buildName(other)}: ${otherBuild.error}` };
    shortages.push(...shortagesOf(other, otherBuild));
    movers.push({ id: other.id, total: otherBuild.pricing.total, assigned_at: other.assigned_at, final_amount: other.final_amount, priced_at: other.updated_at });
  }
  const outOfStock = stockRefusal(shortages);
  if (outOfStock) return outOfStock;

  const now = new Date().toISOString();
  const moved: Mover[] = [];
  for (const m of movers) {
    const claim = admin
      .from("mp_config_responses")
      .update({ status: life.status, assigned_at: now, final_amount: m.total })
      .eq("id", m.id)
      .eq("status", "held")
      .is("order_id", null)
      .is("payment_intent_id", null);
    // ponytail: updated_at versions the Result row only. Save assignment and Reconfigure write result_filling_placements after the row, so a save from another tab landing between this request's reads can leave the earlier mix's price, as the assigned-path reprice below already can. Upgrade: write a Result's row and placements, and this claim, in one database transaction (an RPC).
    const { data: claimed, error: claimErr } = await (m.priced_at == null
      ? claim.is("updated_at", null)
      : claim.eq("updated_at", m.priced_at)
    ).select("id");
    if (claimErr || !claimed?.length) {
      if (!claimErr && moved.length > 0) {
        const { data: mate } = await admin.from("mp_config_responses").select("status").eq("id", m.id).maybeSingle();
        if (mate?.status === life.status) {
          return {
            ok: false,
            status: 409,
            error: "Payment was requested for this Paired build from elsewhere at the same moment, so this request stopped and sent nothing. Both builds are now Waiting on customer; if the customer did not get the email, press Request payment again.",
          };
        }
      }
      const stuck: Mover[] = [];
      for (const back of moved) {
        const { data: undone, error: undoErr } = await admin
          .from("mp_config_responses")
          .update({ status: "held", assigned_at: back.assigned_at, final_amount: back.final_amount })
          .eq("id", back.id)
          .eq("status", life.status)
          .select("id");
        if (undoErr || !undone?.length) stuck.push(back);
      }
      if (stuck.length > 0) {
        return {
          ok: false,
          status: 500,
          error: `Only part of this Paired build moved to Waiting on customer and it could not be put back. Reload, then press Request payment on the build still in Dropped to finish.${claimErr ? ` (${claimErr.message})` : ""}`,
        };
      }
      return claimErr
        ? { ok: false, status: 500, error: claimErr.message }
        : { ok: false, status: 409, error: "This Result changed while the payment was being requested. Reload it and try again." };
    }
    moved.push(m);
  }

  const partner = pickPartner(others ?? [], row.id);
  const partnerTotal = partner
    ? (movers.find((m) => m.id === partner.id)?.total ?? (partner.status === "assigned" && partner.final_amount != null ? Number(partner.final_amount) : null))
    : null;
  const sum = (pick: (m: Mover) => number) => Math.round(movers.reduce((t, m) => t + pick(m), 0) * 100) / 100;
  return {
    ok: true,
    paired: partner && partnerTotal != null ? { label: pairLine(partner), total: partnerTotal } : null,
    saved: sum((m) => Number(m.final_amount ?? 0)),
    sent: sum((m) => m.total),
    movedIds: moved.map((m) => m.id),
  };
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin("results-edit");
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
  let priceChanged: { saved: number; sent: number } | null = null;
  let hold = holdAtAccept(row, []);
  let requestedFor: Array<string | null>;
  if (fromDropped) {
    const moved = await moveOutOfDropped(admin, row, build);
    if (!moved.ok) return NextResponse.json({ error: moved.error }, { status: moved.status });
    paired = moved.paired;
    requestedFor = moved.movedIds;
    if (moved.saved !== moved.sent) priceChanged = { saved: moved.saved, sent: moved.sent };
  } else {
    const partner = await waitingPartner(admin, row);
    if (!partner.ok) return NextResponse.json({ error: partner.error }, { status: partner.status });
    paired = partner.paired;
    requestedFor = [id, partner.partnerId];
    hold = partner.hold;
    if (storedFinal == null || Math.abs(storedFinal - build.pricing.total) >= 0.005) {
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
      if (storedFinal != null) {
        const withMate = (own: number) => Math.round((own + (paired?.total ?? 0)) * 100) / 100;
        priceChanged = { saved: withMate(storedFinal), sent: withMate(build.pricing.total) };
      }
    }
  }

  const label = (itemId: number) => build.nameByItem.get(itemId) ?? `Item #${itemId}`;
  const fillingSummary = build.lines
    .filter((l) => l.role === "filling")
    .map((l) => `${madeOfLabel(l, label(l.item_id))} ×${l.quantity}`);
  const preferences = build.lines
    .filter((l) => l.role === "preference")
    .map((l) => `${l.category}: ${label(l.item_id)}`);
  const addons = build.lines
    .filter((l) => l.role === "addon")
    .map((l) =>
      withDiscountLabel(`${label(l.item_id)} ×${l.quantity}`, l.discount, (n) => `${row.currency ?? "SGD"} ${n.toFixed(2)}`),
    );

  const linkId = fromDropped || paired ? (row.paired_build_id ?? id) : id;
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
      lineDiscounts: build.pricing.lineDiscounts,
      discount: discountRowOf(row.coupon_code, row.coupon_terms, build.pricing.discount),
      services: build.serviceLines.map((l) => ({ label: l.label, amount: l.msrp })),
      shipping: build.pricing.shipping,
      tax: build.pricing.tax,
      total: build.pricing.total,
      currency: row.currency ?? "SGD",
      authorized: hold,
    },
  };

  const needsFinish = needsCustomerFinish(row);
  const updatedEmail = repriced === "updated" && !needsFinish && !paired;
  const rendered =
    updatedEmail
      ? renderResultUpdatedEmail({ ...spec, previousTotal: storedFinal }, await loadEmailCopy(RESULT_EMAIL_COPY.updated))
      : renderResultAssignedEmail(
          { ...spec, needsFinish, paired, previousTotal: fromDropped ? null : (priceChanged?.saved ?? null) },
          await loadEmailCopy(RESULT_EMAIL_COPY.assigned),
        );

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

  await recordResultWork({
    ctx: await currentStaff(),
    resultIds: requestedFor,
    action: "result.request_payment",
    before: { status: row.status, final_amount: storedFinal },
    after: {
      status: "assigned",
      moved_from_dropped: fromDropped,
      repriced,
      final_amount: build.pricing.total,
      paired_total: paired?.total ?? null,
      email: emailStatus,
    },
  });

  return NextResponse.json({
    ok: true,
    emailStatus,
    statusUrl: link,
    repriced,
    emailTemplate: updatedEmail ? "updated" : "assigned",
    finalAmount: build.pricing.total,
    currency: row.currency ?? "SGD",
    status: "assigned",
    movedFromDropped: fromDropped,
    priceChanged,
  });
}
