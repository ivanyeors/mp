import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AftercareFakeDb, RpcHandler } from "@/lib/aftercare/__tests__/fake-db";
import { rowDropReason } from "@/lib/results/drop-reason";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  failingUpdates: new Set<number>(),
  updates: 0,
  rpcDown: false,
  ctx: null as null | { userId: string; email: string; permissions: Set<string> },
  clock: 0,
  stats: [] as string[],
}));

const sum = (rows: Row[]) => rows.reduce((t, r) => t + Number(r.points), 0);

const unlinkOrder: RpcHandler = (args, db) => {
  if (h.rpcDown) return { data: null, error: { message: "database down" } };
  const order = (db.orders ?? []).find((o) => o.id === args.p_order_id);
  if (!order || order.customer_id !== args.p_from) return { data: { status: "order_moved" }, error: null };
  const ids = args.p_result_ids as string[];
  const lines = (db.order_items ?? []).filter((i) => i.order_id === order.id);
  const other = lines.some(
    (l) => (l.kind ?? "goods") !== "service" && !ids.includes(String((l.customization_snapshot as Row | null)?.result_id)),
  );
  if (other) return { data: { status: "other_lines" }, error: null };
  const ledger = (db.points_ledger ??= []);
  const from = args.p_from as string;
  let available = Math.max(sum(ledger.filter((e) => e.customer_id === from)), 0);
  const candidates = (db.points_order_candidates ??= []);
  if (!ledger.some((e) => e.order_id === order.id && e.kind === "earn")) {
    const pending = sum(candidates.filter((c) => c.order_id === order.id && c.customer_id === from));
    if (pending > 0) {
      ledger.push({ id: `earn-${String(order.id)}`, customer_id: from, kind: "earn", points: pending, order_id: order.id });
      available += pending;
    }
    db.points_order_candidates = candidates.filter((c) => c.order_id !== order.id);
  }
  const taken = new Set(ledger.filter((e) => String(e.refund_id ?? "").startsWith("unlink:")).map((e) => String(e.refund_id).slice(7)));
  const refunded = sum(ledger.filter((e) => e.order_id === order.id && e.customer_id === from && e.kind === "clawback" && !String(e.refund_id ?? "").startsWith("unlink:")));
  let total = 0;
  for (const e of ledger.filter((x) => x.order_id === order.id && x.customer_id === from && ["earn", "pillow_named"].includes(String(x.kind)) && !taken.has(String(x.id)))) {
    const owed = Math.max(Number(e.points) + (e.kind === "earn" ? refunded : 0), 0);
    const take = Math.min(owed, available);
    if (take > 0) ledger.push({ id: `claw-${String(e.id)}`, customer_id: from, kind: "clawback", points: -take, order_id: order.id, refund_id: `unlink:${String(e.id)}` });
    available -= take;
    total += take;
  }
  for (const c of db.points_order_candidates ?? []) if (c.order_id === order.id) c.customer_id = args.p_to;
  Object.assign(order, { customer_id: args.p_to, email: String(args.p_email).trim().toLowerCase(), phone: args.p_phone ?? null });
  return { data: { status: "moved", points_taken: total, points_short: 0, entries: [] }, error: null };
};

vi.mock("@/lib/supabase/server", async () => {
  const { fakeAftercareDb: fake } = await import("@/lib/aftercare/__tests__/fake-db");
  const { setMarketingEmailRpc: rpc } = await import("@/lib/marketing-consent/__tests__/fake-consent");
  const failing: unknown = new Proxy(
    {},
    {
      get: (_, key) =>
        key === "then"
          ? (resolve: (v: unknown) => unknown) => resolve({ data: null, error: { message: "database down" } })
          : () => failing,
    },
  );
  return {
    supabaseAdmin: () => {
      const client = fake(h.db as AftercareFakeDb, { set_marketing_email: rpc, unlink_result_order: (a, d) => unlinkOrder(a, d) });
      const from = client.from.bind(client);
      return {
        ...client,
        from: (table: string) => {
          const q = from(table);
          if (table !== "mp_config_responses") return q;
          const update = q.update;
          q.update = (patch: Record<string, unknown>) => {
            h.updates += 1;
            return h.failingUpdates.has(h.updates) ? (failing as typeof q) : update(patch);
          };
          return q;
        },
      };
    },
  };
});
vi.mock("@/lib/auth/admin", async () => {
  const { NextResponse: R } = await import("next/server");
  return {
    requireAdminContext: async (key: string) => {
      if (!h.ctx) throw R.json({ error: "Unauthorized" }, { status: 401 });
      if (!h.ctx.permissions.has(key)) throw R.json({ error: "Forbidden" }, { status: 403 });
      return h.ctx;
    },
  };
});
vi.mock("@/lib/auth/audit", () => ({
  recordAdminAction: async (input: { action: string; entityType: string; entityId: string; before: unknown; after: unknown }) => {
    h.clock += 1;
    (h.db.admin_audit_log ??= []).push({
      id: `audit-${h.clock}`,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId,
      before: input.before ?? null,
      after: input.after ?? null,
      created_at: new Date(Date.UTC(2026, 11, 18) + h.clock * 1000).toISOString(),
    });
  },
}));
vi.mock("@/lib/ecommerce/customers", () => ({
  findCustomerByEmail: async (email: string) => h.db.customers!.find((c) => c.email === email.toLowerCase().trim()) ?? null,
  findOrCreateCustomer: async (email: string, extra: Record<string, unknown>) => {
    const found = h.db.customers!.find((c) => c.email === email);
    if (found) return found;
    const row = { id: `c-${h.db.customers!.length + 1}`, email, phone: null, marketing_email: "not_subscribed", ...extra };
    h.db.customers!.push(row);
    return row;
  },
  updateCustomerStats: async (id: string) => void h.stats.push(id),
}));

const { POST: link } = await import("@/app/api/results/[id]/customer/route");
const { GET: preview, POST: unlink } = await import("@/app/api/results/[id]/customer/unlink/route");

const RID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const JORGE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const GUEST = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ANA = "11111111-1111-4111-8111-111111111111";
const ORDER = "0d0d0d0d-0000-4000-8000-000000000001";
const SAVED_AT = "2026-12-10T02:00:00.000Z";

const call = (handler: typeof link | typeof unlink, url: string, id: string, body?: unknown) =>
  handler(
    new Request(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    { params: Promise.resolve({ id }) },
  );
const linkTo = (customerId: string, extra: Record<string, unknown> = {}, id = RID) =>
  call(link, `https://x.test/api/results/${id}/customer`, id, { mode: "link", customerId, marketingEmail: false, ...extra });
const doUnlink = (id = RID) => call(unlink, `https://x.test/api/results/${id}/customer/unlink`, id, {});
const look = (id = RID) => call(preview, `https://x.test/api/results/${id}/customer/unlink`, id);

const rowOf = (id = RID) => h.db.mp_config_responses!.find((r) => r.id === id)!;
const orderRow = () => h.db.orders!.find((o) => o.id === ORDER)!;
const available = (customerId: string) => Math.max(sum(h.db.points_ledger!.filter((e) => e.customer_id === customerId)), 0);
const pending = (customerId: string) => sum((h.db.points_order_candidates ?? []).filter((c) => c.customer_id === customerId));

function draft(row: Row = {}, id = RID): Row {
  return {
    id,
    paired_build_id: null,
    product_type: "pillow",
    status: null,
    source: "online_customization",
    payment_intent_id: null,
    created_at: SAVED_AT,
    order_id: null,
    topup_paid_at: null,
    authorized_amount: null,
    assigned_at: null,
    updated_at: SAVED_AT,
    customer_id: null,
    customer_email: "guest@x.test",
    customer_phone: "+6588887777",
    data: { name: "Ada", configurator: "full", pillowFor: "self" },
    ...row,
  };
}

function pay(ids: string[], points: { earned?: number; pending?: number; named?: number }) {
  for (const id of ids) Object.assign(rowOf(id), { status: "captured", order_id: ORDER, updated_at: "2026-12-12T00:00:00.000Z" });
  h.db.orders = [
    { id: ORDER, order_number: "1043", customer_id: JORGE, email: "jorge@x.test", phone: null, paid_at: "2026-12-12T00:00:00.000Z" },
  ];
  h.db.order_items = [
    ...ids.map((id, n) => ({ id: `line-${n}`, order_id: ORDER, kind: "goods", customization_snapshot: { result_id: id } })),
    { id: "line-svc", order_id: ORDER, kind: "service", customization_snapshot: null },
  ];
  if (points.earned) h.db.points_ledger!.push({ id: "earn-1", customer_id: JORGE, kind: "earn", points: points.earned, order_id: ORDER });
  if (points.pending) h.db.points_order_candidates = [{ order_id: ORDER, customer_id: JORGE, points: points.pending }];
  if (points.named) h.db.points_ledger!.push({ id: "named-1", customer_id: JORGE, kind: "pillow_named", points: points.named, order_id: ORDER });
}

beforeEach(() => {
  h.failingUpdates = new Set();
  h.updates = 0;
  h.rpcDown = false;
  h.clock = 0;
  h.stats = [];
  h.ctx = {
    userId: "u-1",
    email: "staff@x.test",
    permissions: new Set(["results", "customers", "customers-edit", "customer-fittings"]),
  };
  h.db = {
    customers: [
      { id: JORGE, email: "jorge@x.test", first_name: "Jorge", last_name: "Tan", phone: "+6590000000", marketing_email: "not_subscribed" },
      { id: GUEST, email: "guest@x.test", first_name: "Gwen", last_name: null, phone: null, marketing_email: "subscribed" },
    ],
    customer_consent_events: [],
    customer_sleepers: [{ id: ANA, customer_id: JORGE, name: "Ana", created_by: "customer" }],
    mp_config_responses: [draft()],
    admin_audit_log: [],
    points_ledger: [{ id: "adjust-1", customer_id: JORGE, kind: "adjust", points: 1000, order_id: null }],
    points_order_candidates: [],
  };
});

describe("Unlink: who may", () => {
  it("needs customers-edit (and results, as the link does): anyone else gets a 403 and nothing moves", async () => {
    await linkTo(JORGE);
    const linked = structuredClone(rowOf());
    h.ctx!.permissions = new Set(["results", "customers"]);
    expect((await doUnlink()).status).toBe(403);
    expect((await look()).status).toBe(403);
    h.ctx!.permissions = new Set(["customers", "customers-edit"]);
    expect((await doUnlink()).status).toBe(403);
    h.ctx = null;
    expect((await doUnlink()).status).toBe(401);
    expect(rowOf()).toEqual(linked);
  });
});

describe("Unlink: an unpaid Result", () => {
  it("link then unlink leaves the row as it was before, email, phone and data included", async () => {
    const before = structuredClone(rowOf());
    expect((await linkTo(JORGE, { pillowFor: { newName: "Mei" } })).status).toBe(200);
    expect(rowOf()).toMatchObject({ customer_id: JORGE, customer_email: "jorge@x.test", data: { pillowFor: "other", pillowForBy: "staff" } });

    const res = await doUnlink();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, customerId: GUEST, email: "guest@x.test", created: false, orderNumber: null, pointsTaken: 0 });
    expect(rowOf()).toEqual(before);
    expect(h.db.customer_sleepers!.map((s) => s.name)).toEqual(["Ana", "Mei"]);
    const audit = h.db.admin_audit_log!.at(-1)!;
    expect(audit).toMatchObject({
      action: "result.customer_unlink",
      entity_id: RID,
      before: { customer_id: JORGE, customer_email: "jorge@x.test" },
      after: { customer_id: null, customer_email: "guest@x.test", customer: GUEST, dropped: false, order: null },
    });
  });

  it("one that had no email is back in Dropped, linked to no one", async () => {
    h.db.mp_config_responses = [draft({ customer_email: null, customer_phone: null, data: { name: "Walk in" }, source: "manual" })];
    await linkTo(JORGE);
    expect(rowOf()).toMatchObject({ customer_id: JORGE, customer_email: "jorge@x.test", customer_phone: "+6590000000" });

    const res = await doUnlink();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, customerId: null, email: null });
    expect(rowOf()).toMatchObject({ customer_id: null, customer_email: null, customer_phone: null, data: { name: "Walk in" } });
    expect(rowDropReason({ ...rowOf(), order: null } as Parameters<typeof rowDropReason>[0])).not.toBeNull();
    expect(h.db.customers).toHaveLength(2);
  });

  it("an earlier email with no Customer yet gets one, the way a customisation email does", async () => {
    h.db.mp_config_responses = [draft({ customer_email: "new@x.test" })];
    await linkTo(JORGE);
    const res = await doUnlink();
    expect(await res.json()).toMatchObject({ ok: true, created: true, email: "new@x.test" });
    expect(h.db.customers!.find((c) => c.email === "new@x.test")).toMatchObject({ first_name: "Ada" });
    expect(rowOf()).toMatchObject({ customer_id: null, customer_email: "new@x.test" });
  });

  it("two links to the same account are undone together, back to before the first", async () => {
    const before = structuredClone(rowOf());
    await linkTo(JORGE);
    await linkTo(JORGE, { pillowFor: { sleeperId: ANA } });
    expect(rowOf().data).toMatchObject({ sleeperId: ANA });
    expect((await doUnlink()).status).toBe(200);
    expect(rowOf()).toEqual(before);
  });

  it("is refused for a Result never linked by Staff, one already that account's by email, and one changed since", async () => {
    expect((await doUnlink()).status).toBe(409);

    h.db.mp_config_responses = [draft({ customer_email: "jorge@x.test" })];
    await linkTo(JORGE, { pillowFor: { sleeperId: ANA } });
    const refused = await doUnlink();
    expect(refused.status).toBe(409);
    expect((await refused.json()).error).toMatch(/already Jorge Tan's by its email/);

    h.db.mp_config_responses = [draft()];
    h.db.admin_audit_log = [];
    await linkTo(JORGE);
    rowOf().customer_id = null;
    expect((await doUnlink()).status).toBe(409);
    expect(rowOf().customer_email).toBe("jorge@x.test");
  });

  it("a second unlink finds nothing to undo", async () => {
    await linkTo(JORGE);
    expect((await doUnlink()).status).toBe(200);
    const again = await doUnlink();
    expect(again.status).toBe(409);
    expect((await again.json()).error).toMatch(/nothing to unlink/);
  });
});

describe("Unlink: a Paired build is unlinked as one", () => {
  const ANCHOR = "aaaaaaaa-aaaa-4aaa-8aaa-0000000000a1";
  const COMPANION = "aaaaaaaa-aaaa-4aaa-8aaa-0000000000b2";

  beforeEach(() => {
    h.db.mp_config_responses = [
      draft({ paired_build_id: ANCHOR, product_type: "bolster", data: { heightCm: "158" } }, COMPANION),
      draft({ paired_build_id: ANCHOR }, ANCHOR),
    ];
  });

  it("unlinking the companion unlinks both builds, each as it was", async () => {
    const before = structuredClone(h.db.mp_config_responses);
    expect(await (await linkTo(JORGE, {}, ANCHOR)).json()).toMatchObject({ resultIds: [ANCHOR, COMPANION] });
    const res = await doUnlink(COMPANION);
    expect(res.status).toBe(200);
    expect((await res.json()).results.map((r: Row) => r.id)).toEqual([ANCHOR, COMPANION]);
    expect(h.db.mp_config_responses).toEqual(before);
    expect(h.db.admin_audit_log!.filter((a) => a.action === "result.customer_unlink").map((a) => a.entity_id)).toEqual([ANCHOR, COMPANION]);
  });

  it("when the second build changed meanwhile, the first is put back linked, and nothing is audited", async () => {
    await linkTo(JORGE, {}, ANCHOR);
    const linked = structuredClone(h.db.mp_config_responses);
    const audits = h.db.admin_audit_log!.length;
    h.failingUpdates = new Set([h.updates + 2]);
    const res = await doUnlink(ANCHOR);
    expect(res.status).toBe(500);
    expect(h.db.mp_config_responses).toEqual(linked);
    expect(h.db.admin_audit_log).toHaveLength(audits);
  });

  it("a put-back that fails is audited and says which build was unlinked", async () => {
    await linkTo(JORGE, {}, ANCHOR);
    h.failingUpdates = new Set([h.updates + 2, h.updates + 3]);
    const res = await doUnlink(ANCHOR);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("The Mpillow was unlinked, but the Mbolster wasn't. Reload, then unlink the Mbolster again.");
    expect(body.results).toEqual([{ id: ANCHOR, customerId: null, email: "guest@x.test" }]);
    expect(h.db.admin_audit_log!.filter((a) => a.action === "result.customer_unlink").map((a) => a.entity_id)).toEqual([ANCHOR]);
    expect(rowOf(COMPANION)).toMatchObject({ customer_id: JORGE });
  });

  it("a paid pair moves its one Order with both builds", async () => {
    await linkTo(JORGE, {}, ANCHOR);
    pay([ANCHOR, COMPANION], { earned: 300 });
    const res = await doUnlink(COMPANION);
    expect(res.status).toBe(200);
    expect(orderRow()).toMatchObject({ customer_id: GUEST, email: "guest@x.test" });
    expect(rowOf(ANCHOR)).toMatchObject({ customer_email: "guest@x.test", customer_id: null });
    expect(rowOf(COMPANION)).toMatchObject({ customer_email: "guest@x.test", customer_id: null });
  });
});

describe("Unlink: a paid Result's Order moves with it, and the account loses what it earned", () => {
  it("released: the Order goes to the earlier email's Customer and the balance drops by exactly its earn and named units", async () => {
    await linkTo(JORGE);
    pay([RID], { earned: 300, named: 10 });
    h.db.points_ledger!.push({ id: "spend-1", customer_id: JORGE, kind: "spend", points: -100, order_id: ORDER });
    const balance = available(JORGE);

    const seen = await look();
    expect(await seen.json()).toMatchObject({
      ok: true,
      account: { id: JORGE, email: "jorge@x.test", name: "Jorge Tan" },
      target: { customerId: GUEST, email: "guest@x.test", name: "Gwen" },
      order: { id: ORDER, orderNumber: "1043", paid: true, points: 310, pointsKept: 0 },
    });

    const res = await doUnlink();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, customerId: GUEST, orderNumber: "1043", pointsTaken: 310 });
    expect(orderRow()).toMatchObject({ customer_id: GUEST, email: "guest@x.test", phone: "+6588887777" });
    expect(available(JORGE)).toBe(balance - 310);
    expect(h.db.points_ledger!.filter((e) => e.customer_id === GUEST)).toEqual([]);
    expect(h.db.points_ledger!.find((e) => e.id === "spend-1")).toBeTruthy();
    expect(h.stats.sort()).toEqual([GUEST, JORGE].sort());
    expect(h.db.admin_audit_log!.at(-1)!.after).toMatchObject({
      order: { id: ORDER, order_number: "1043", moved: true, from: JORGE, to: GUEST, email: "guest@x.test" },
      points: { taken: 310 },
    });
  });

  it("pending: the account's balance drops by exactly the Order's Pending points, and Guest never gets them", async () => {
    await linkTo(JORGE);
    pay([RID], { pending: 200 });
    const before = available(JORGE) + pending(JORGE);
    expect(await (await look()).json()).toMatchObject({ order: { paid: true, points: 200 } });

    expect((await doUnlink()).status).toBe(200);
    expect(available(JORGE) + pending(JORGE)).toBe(before - 200);
    expect(pending(GUEST) + available(GUEST)).toBe(0);
  });

  it("is refused for a paid Result that had no email before: the Order keeps it", async () => {
    h.db.mp_config_responses = [draft({ customer_email: null, customer_phone: null, source: "manual", data: { name: "Walk in" } })];
    await linkTo(JORGE);
    pay([RID], { earned: 300 });
    const linked = structuredClone(rowOf());
    const balance = available(JORGE);

    const res = await doUnlink();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This Result had no email before it was linked, and Order 1043 must keep one, so it stays with Jorge Tan.");
    expect(rowOf()).toEqual(linked);
    expect(orderRow().customer_id).toBe(JORGE);
    expect(available(JORGE)).toBe(balance);
  });

  it("is refused when the Order holds anything besides this Result: an Order is never split", async () => {
    await linkTo(JORGE);
    pay([RID], { earned: 300 });
    h.db.order_items!.push({ id: "line-shop", order_id: ORDER, kind: "goods", customization_snapshot: null });
    const linked = structuredClone(rowOf());

    const res = await doUnlink();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/Order 1043 holds more than this Result/);
    expect(rowOf()).toEqual(linked);
    expect(orderRow().customer_id).toBe(JORGE);
    expect(available(JORGE)).toBe(1300);
  });

  it("when the Order can't move, the Result is put back linked: never half moved", async () => {
    await linkTo(JORGE);
    pay([RID], { earned: 300 });
    const linked = structuredClone(rowOf());
    h.rpcDown = true;

    const res = await doUnlink();
    expect(res.status).toBe(500);
    expect(rowOf()).toEqual(linked);
    expect(orderRow().customer_id).toBe(JORGE);
    expect(available(JORGE)).toBe(1300);
    expect(h.db.admin_audit_log!.some((a) => a.action === "result.customer_unlink")).toBe(false);
  });
});
