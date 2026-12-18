import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminContext, type AdminContext } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { hasPermission } from "@/lib/auth/permissions";
import { normalizePhone } from "@/lib/appointments/phone";
import { findOrCreateCustomerId, newCustomerFields } from "@/lib/crm/customisation-customer";
import { dropCreatedSleeper, resolvePerson } from "@/lib/customer-pillow/staff-server";
import { SleeperName } from "@/lib/customer-pillow/staff";
import { findCustomerByEmail } from "@/lib/ecommerce/customers";
import { readMarketingEmailState, recordBoxConsent } from "@/lib/marketing-consent/consent";
import { rowDropReason } from "@/lib/results/drop-reason";
import { normaliseResultEmail } from "@/lib/results/owner";
import { resultContactEditable } from "@/lib/results/result-customer";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PhoneSchema = z.string().trim().max(40).optional();

const PillowForSchema = z
  .union([z.literal("self"), z.object({ sleeperId: z.guid() }).strict(), z.object({ newName: SleeperName }).strict()])
  .optional();

const BodySchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("link"),
    customerId: z.string().uuid(),
    phone: PhoneSchema,
    marketingEmail: z.boolean(),
    pillowFor: PillowForSchema,
  }),
  z.object({
    mode: z.literal("create"),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
    name: z.string().trim().max(120).optional(),
    phone: PhoneSchema,
    marketingEmail: z.boolean(),
    pillowFor: PillowForSchema,
  }),
]);

type ResultRow = {
  id: string;
  status: string | null;
  source: string | null;
  payment_intent_id: string | null;
  created_at: string | null;
  order_id: string | null;
  topup_paid_at: string | null;
  authorized_amount: number | null;
  assigned_at: string | null;
  updated_at: string | null;
  customer_id: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  data: unknown;
};

const RESULT_COLUMNS =
  "id, status, source, payment_intent_id, created_at, order_id, topup_paid_at, authorized_amount, assigned_at, updated_at, customer_id, customer_email, customer_phone, data";

function inDropped(row: ResultRow): boolean {
  return !row.order_id && rowDropReason({ ...row, order: null }) !== null;
}

function withPillowFor(data: unknown, sleeperId: string | null): Record<string, unknown> {
  const stored = data && typeof data === "object" && !Array.isArray(data) ? { ...(data as Record<string, unknown>) } : {};
  delete stored.sleeperId;
  return sleeperId ? { ...stored, pillowFor: "other", sleeperId } : { ...stored, pillowFor: "self" };
}

type CustomerRow = { id: string; email: string; phone: string | null };

const json = (body: unknown, status = 200) => NextResponse.json(body, { status });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx: AdminContext;
  try {
    ctx = await requireAdminContext("customers-edit");
  } catch (denied) {
    if (denied instanceof NextResponse) return denied;
    throw denied;
  }
  if (!hasPermission(ctx, "results")) return json({ error: "Forbidden" }, 403);

  const { id } = await params;
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten() }, 400);
  const body = parsed.data;
  if (body.pillowFor !== undefined && !hasPermission(ctx, "customer-fittings")) {
    return json({ error: "Only Staff who manage pillows on record can say whose pillow it is." }, 403);
  }

  let phone: string | null = null;
  if (body.phone) {
    phone = normalizePhone(body.phone);
    if (!phone) return json({ error: "That mobile number doesn't look right.", field: "phone" }, 400);
  }

  const admin = supabaseAdmin();
  const { data: rowData, error: rowErr } = await admin
    .from("mp_config_responses")
    .select(RESULT_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (rowErr) return json({ error: rowErr.message }, 500);
  if (!rowData) return json({ error: "Not found" }, 404);
  const row = rowData as ResultRow;
  const editable = inDropped(row) || resultContactEditable(row);
  const resultEmail = normaliseResultEmail(row.customer_email);
  const lockedEmail = () =>
    json(
      {
        error:
          "This Result's email is where its emails and link already go, so it can only belong to the customer with that email.",
        field: "email",
      },
      409,
    );
  if (!editable && body.mode === "create" && body.email && body.email !== resultEmail) return lockedEmail();

  let customer: CustomerRow;
  let created = false;
  if (body.mode === "link") {
    const { data, error } = await admin.from("customers").select("id, email, phone").eq("id", body.customerId).maybeSingle();
    if (error) return json({ error: error.message }, 500);
    if (!data) return json({ error: "That customer no longer exists." }, 404);
    customer = data as CustomerRow;
  } else {
    const email = body.email ?? resultEmail;
    if (!email) return json({ error: "An email is needed to create a customer.", field: "email" }, 400);
    try {
      const found = await findCustomerByEmail(email);
      if (found) {
        customer = { id: found.id, email: found.email, phone: found.phone ?? null };
      } else {
        const stored = row.data && typeof row.data === "object" ? (row.data as Record<string, unknown>) : {};
        const name = body.name ?? (typeof stored.name === "string" ? stored.name : null);
        const newId = await findOrCreateCustomerId(email, newCustomerFields({ name, phone }));
        customer = { id: newId, email, phone };
        created = true;
      }
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : "Couldn't create the customer." }, 500);
    }
  }

  const customerEmail = normaliseResultEmail(customer.email);
  if (!editable && customerEmail !== resultEmail) return lockedEmail();

  let person: { sleeperId: string | null; created: boolean } | null = null;
  if (body.pillowFor !== undefined) {
    const resolved = await resolvePerson(admin, customer.id, body.pillowFor === "self" ? { sleeperId: null } : body.pillowFor, ctx);
    if (!resolved.ok) return json({ error: resolved.error, field: "pillowFor" }, resolved.status);
    person = resolved;
  }

  if (phone && !customer.phone) {
    const { error } = await admin.from("customers").update({ phone }).eq("id", customer.id).is("phone", null);
    if (error) {
      if (person) await dropCreatedSleeper(admin, customer.id, person, ctx);
      return json({ error: error.message }, 500);
    }
  }

  const patch: Record<string, unknown> = { customer_id: customer.id };
  if (editable) {
    patch.customer_email = customerEmail;
    if (!row.customer_phone && (phone ?? customer.phone)) patch.customer_phone = phone ?? customer.phone;
  }
  const written = person ? { ...patch, data: withPillowFor(row.data, person.sleeperId) } : patch;
  let update = admin.from("mp_config_responses").update(written).eq("id", row.id);
  update = row.status == null ? update.is("status", null) : update.eq("status", row.status);
  update = row.customer_email == null ? update.is("customer_email", null) : update.eq("customer_email", row.customer_email);
  update = row.updated_at == null ? update.is("updated_at", null) : update.eq("updated_at", row.updated_at);
  const { data: updated, error: updateErr } = await update.select("id");
  if (updateErr || !updated || updated.length === 0) {
    if (person) await dropCreatedSleeper(admin, customer.id, person, ctx);
    if (updateErr) return json({ error: updateErr.message }, 500);
    return json({ error: "This Result changed while you were editing it. Reload and try again." }, 409);
  }

  await recordBoxConsent(admin, customer.id, body.marketingEmail, "customisation");
  const marketingEmail = await readMarketingEmailState(admin, customer.id).catch(() => null);

  await recordAdminAction({
    actor: ctx,
    action: "result.customer_link",
    entityType: "result",
    entityId: row.id,
    before: { customer_id: row.customer_id, customer_email: row.customer_email },
    after: {
      ...patch,
      ...(person ? { pillow_for: person.sleeperId ? "other" : "self", sleeper_id: person.sleeperId } : {}),
      created,
      marketing_box: body.marketingEmail,
    },
  });

  return json({ ok: true, customerId: customer.id, created, email: customerEmail, marketingEmail });
}
