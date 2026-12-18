import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminContext, type AdminContext } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { hasPermission } from "@/lib/auth/permissions";
import { normalizePhone } from "@/lib/appointments/phone";
import { findOrCreateCustomerId, newCustomerFields } from "@/lib/crm/customisation-customer";
import { PILLOW_FOR_KEYS } from "@/lib/customer-pillow/pillow-for";
import { dropCreatedSleeper, resolvePerson } from "@/lib/customer-pillow/staff-server";
import { SleeperName } from "@/lib/customer-pillow/staff";
import { findCustomerByEmail } from "@/lib/ecommerce/customers";
import { readMarketingEmailState, recordBoxConsent } from "@/lib/marketing-consent/consent";
import { rowDropReason } from "@/lib/results/drop-reason";
import { productLabel } from "@/lib/results/queue-pairs";
import { LINKED_EMAIL, LINKED_PHONE, normaliseResultEmail } from "@/lib/results/owner";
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
  paired_build_id: string | null;
  product_type: string | null;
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
  "id, paired_build_id, product_type, status, source, payment_intent_id, created_at, order_id, topup_paid_at, authorized_amount, assigned_at, updated_at, customer_id, customer_email, customer_phone, data";

function inDropped(row: ResultRow): boolean {
  return !row.order_id && rowDropReason({ ...row, order: null }) !== null;
}

function storedAnswers(data: unknown): Record<string, unknown> {
  return data && typeof data === "object" && !Array.isArray(data) ? { ...(data as Record<string, unknown>) } : {};
}

function withoutPillowFor(data: unknown): Record<string, unknown> | null {
  const stored = storedAnswers(data);
  if (!PILLOW_FOR_KEYS.some((key) => key in stored)) return null;
  for (const key of PILLOW_FOR_KEYS) delete stored[key];
  return stored;
}

function withPillowFor(data: unknown, sleeperId: string | null): Record<string, unknown> {
  const stored = withoutPillowFor(data) ?? storedAnswers(data);
  return sleeperId
    ? { ...stored, pillowFor: "other", sleeperId, pillowForBy: "staff" }
    : { ...stored, pillowFor: "self", pillowForBy: "staff" };
}

function pillowForFacts(data: unknown): Record<(typeof PILLOW_FOR_KEYS)[number], unknown> {
  const stored = storedAnswers(data);
  return { pillowFor: stored.pillowFor ?? null, sleeperId: stored.sleeperId ?? null, pillowForBy: stored.pillowForBy ?? null };
}

function contactEditable(row: ResultRow): boolean {
  return inDropped(row) || resultContactEditable(row);
}

async function pairOf(admin: ReturnType<typeof supabaseAdmin>, row: ResultRow): Promise<ResultRow[] | { error: string }> {
  if (!row.paired_build_id) return [row];
  const { data, error } = await admin.from("mp_config_responses").select(RESULT_COLUMNS).eq("paired_build_id", row.paired_build_id);
  if (error) return { error: error.message };
  const members = (data ?? []) as ResultRow[];
  if (!members.some((m) => m.id === row.id)) return [];
  return [...members].sort((a, b) => Number(b.id === b.paired_build_id) - Number(a.id === a.paired_build_id));
}

type Written = { before: ResultRow; patch: Record<string, unknown>; updatedAt: string | null };

async function writeGuarded(
  admin: ReturnType<typeof supabaseAdmin>,
  member: ResultRow,
  patch: Record<string, unknown>,
): Promise<{ ok: true; updatedAt: string | null } | { ok: false; error: string | null }> {
  let update = admin.from("mp_config_responses").update(patch).eq("id", member.id);
  update = member.status == null ? update.is("status", null) : update.eq("status", member.status);
  update = member.customer_email == null ? update.is("customer_email", null) : update.eq("customer_email", member.customer_email);
  update = member.updated_at == null ? update.is("updated_at", null) : update.eq("updated_at", member.updated_at);
  const { data, error } = await update.select("id, updated_at");
  if (error) return { ok: false, error: error.message };
  const row = (data ?? [])[0] as { updated_at?: string | null } | undefined;
  return row ? { ok: true, updatedAt: row.updated_at ?? null } : { ok: false, error: null };
}

async function putBack(admin: ReturnType<typeof supabaseAdmin>, written: readonly Written[]): Promise<Written[]> {
  const stayed: Written[] = [];
  for (const link of [...written].reverse()) {
    const { before, patch, updatedAt } = link;
    const restore = Object.fromEntries(Object.keys(patch).map((key) => [key, before[key as keyof ResultRow] ?? null]));
    let update = admin.from("mp_config_responses").update(restore).eq("id", before.id);
    update = updatedAt == null ? update.is("updated_at", null) : update.eq("updated_at", updatedAt);
    const { data, error } = await update.select("id");
    if (error || !data?.length) stayed.unshift(link);
  }
  return stayed;
}

type CustomerRow = { id: string; email: string; phone: string | null };

const json = (body: unknown, status = 200) => NextResponse.json(body, { status });

const CHANGED = "This Result changed while you were editing it. Reload and try again.";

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
  const pair = await pairOf(admin, row);
  if ("error" in pair) return json({ error: pair.error }, 500);
  if (pair.length === 0) return json({ error: CHANGED }, 409);
  const members = pair;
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
  const lockedFor = (email: string | null) =>
    members.some((m) => !contactEditable(m) && normaliseResultEmail(m.customer_email) !== email);
  if (body.mode === "create" && body.email && lockedFor(body.email)) return lockedEmail();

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
  if (lockedFor(customerEmail)) return lockedEmail();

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

  const alreadyTheirs = (member: ResultRow) =>
    member.customer_id === customer.id ||
    (member.customer_id == null && normaliseResultEmail(member.customer_email) === customerEmail);

  const linkPatch = (member: ResultRow): Record<string, unknown> => {
    const patch: Record<string, unknown> = { customer_id: customer.id };
    if (contactEditable(member)) {
      patch.customer_email = customerEmail;
      if (!member.customer_phone && (phone ?? customer.phone)) patch.customer_phone = phone ?? customer.phone;
    }
    const answers = person
      ? withPillowFor(member.data, person.sleeperId)
      : alreadyTheirs(member)
        ? null
        : withoutPillowFor(member.data);
    const givesEmail = patch.customer_email !== undefined && normaliseResultEmail(member.customer_email) !== customerEmail;
    const marks = {
      ...(givesEmail ? { [LINKED_EMAIL]: customerEmail } : {}),
      ...(patch.customer_phone !== undefined ? { [LINKED_PHONE]: patch.customer_phone } : {}),
    };
    const data = Object.keys(marks).length > 0 ? { ...(answers ?? storedAnswers(member.data)), ...marks } : answers;
    return data ? { ...patch, data } : patch;
  };

  const settle = async (linked: readonly Written[]) => {
    await recordBoxConsent(admin, customer.id, body.marketingEmail, "customisation");
    const marketingEmail = await readMarketingEmailState(admin, customer.id).catch(() => null);
    for (const { before, patch } of linked) {
      const { data, ...contact } = patch;
      await recordAdminAction({
        actor: ctx,
        action: "result.customer_link",
        entityType: "result",
        entityId: before.id,
        before: {
          customer_id: before.customer_id,
          customer_email: before.customer_email,
          customer_phone: before.customer_phone,
          ...pillowForFacts(before.data),
        },
        after: {
          ...contact,
          ...(data ? pillowForFacts(data) : {}),
          created,
          marketing_box: body.marketingEmail,
          pair: members.map((m) => m.id),
        },
      });
    }
    return {
      customerId: customer.id,
      created,
      email: customerEmail,
      marketingEmail,
      resultIds: linked.map(({ before }) => before.id),
    };
  };

  const written: Written[] = [];
  for (const member of members) {
    const before = { ...member };
    const patch = linkPatch(member);
    const outcome = await writeGuarded(admin, member, patch);
    if (!outcome.ok) {
      const status = outcome.error ? 500 : 409;
      const stayed = await putBack(admin, written);
      if (stayed.length === 0) {
        if (person) await dropCreatedSleeper(admin, customer.id, person, ctx);
        return json({ error: outcome.error ?? CHANGED }, status);
      }
      const kept = stayed.map(({ before: b }) => productLabel(b)).join(" and ");
      const missed = productLabel(member);
      return json(
        {
          error: `The ${kept} stayed linked to ${customerEmail}, but the ${missed} didn't link. Reload, then link the ${missed} again.`,
          ...(await settle(stayed)),
        },
        status,
      );
    }
    written.push({ before, patch, updatedAt: outcome.updatedAt });
  }

  return json({ ok: true, ...(await settle(written)) });
}
