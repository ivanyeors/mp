import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AftercareFakeDb } from "@/lib/aftercare/__tests__/fake-db";
import { CHANGED } from "@/lib/results/customer-link-rows";
import { rowDropReason } from "@/lib/results/drop-reason";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  rpcDown: false,
  replyLost: false,
  readsDown: false,
  auditDown: false,
  beforeRpc: null as null | (() => void),
  afterRpc: null as null | (() => void),
  ctx: null as null | { userId: string; email: string; permissions: Set<string> },
  clock: 0,
  stats: [] as string[],
}));

const sum = (rows: Row[]) => rows.reduce((t, r) => t + Number(r.points), 0);

vi.mock("@/lib/supabase/server", async () => {
  const { fakeAftercareDb: fake } = await import("@/lib/aftercare/__tests__/fake-db");
  const { setMarketingEmailRpc: rpc } = await import("@/lib/marketing-consent/__tests__/fake-consent");
  const { unlinkResultRpc } = await import("@/lib/results/__tests__/unlink-result.fake");
  const down = { data: null, error: { message: "database down" } };
  const failing: unknown = new Proxy(
    {},
    { get: (_, key) => (key === "then" ? (resolve: (v: unknown) => unknown) => resolve(down) : () => failing) },
  );
  return {
    supabaseAdmin: () => {
      const client = fake(h.db as AftercareFakeDb, {
        set_marketing_email: rpc,
        unlink_result: (args, db) => {
          h.beforeRpc?.();
          if (h.rpcDown) return down;
          const out = unlinkResultRpc(args, db);
          h.afterRpc?.();
          return h.replyLost ? { data: null, error: { message: "connection reset" } } : out;
        },
      });
      const from = client.from.bind(client);
      return { ...client, from: (table: string) => (h.readsDown ? (failing as ReturnType<typeof from>) : from(table)) };
    },
  };
});
vi.mock("@/lib/auth/admin", async () => {
  const { NextResponse: R } = await import("next/server");
  return {
    requireAdminContext: async (key: string) => {
      if (!h.ctx) throw R.json({ error: "Unauthorized" }, { status: 401 });
      if (!h.ctx.permissions.has(key)) throw R.json({ error: "You don't have permission to change this" }, { status: 403 });
      return h.ctx;
    },
  };
});
vi.mock("@/lib/auth/audit", () => {
  type Input = { action: string; entityType: string; entityId: string; before: unknown; after: unknown };
  const recorded = async (input: Input) => {
    if (h.auditDown) return false;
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
    return true;
  };
  return { adminActionRecorded: recorded, recordAdminAction: async (input: Input) => void (await recorded(input)) };
});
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
const { staffLinkedIds } = await import("@/lib/results/customer-unlink");
const { supabaseAdmin } = await import("@/lib/supabase/server");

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
    {
      id: ORDER,
      order_number: "1043",
      customer_id: JORGE,
      email: "jorge@x.test",
      phone: "+6591234567",
      shipping_address: { recipient: "Ada", line1: "1 Ada Road" },
      paid_at: "2026-12-12T00:00:00.000Z",
    },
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
  h.rpcDown = false;
  h.replyLost = false;
  h.readsDown = false;
  h.auditDown = false;
  h.beforeRpc = null;
  h.afterRpc = null;
  h.clock = 0;
  h.stats = [];
  h.ctx = {
    userId: "u-1",
    email: "staff@x.test",
    permissions: new Set(["results", "results-edit", "customers", "customers-edit", "customer-fittings"]),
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
  it("needs customers-edit and results-edit, as the link does: anyone else gets a 403 and nothing moves", async () => {
    await linkTo(JORGE);
    const linked = structuredClone(rowOf());
    h.ctx!.permissions = new Set(["results", "results-edit", "customers"]);
    const refused = await doUnlink();
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: "You don't have permission to change this" });
    expect((await look()).status).toBe(403);
    h.ctx!.permissions = new Set(["customers", "customers-edit"]);
    expect((await doUnlink()).status).toBe(403);
    h.ctx!.permissions = new Set(["results", "customers", "customers-edit"]);
    expect((await doUnlink()).status).toBe(403);
    expect((await look()).status).toBe(403);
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

  it("is refused for a Result never linked by Staff, one whose earlier email became that account's, and one changed since", async () => {
    expect((await doUnlink()).status).toBe(409);

    h.db.mp_config_responses = [draft({ customer_email: "new@x.test" })];
    await linkTo(JORGE);
    const jorge = h.db.customers!.find((c) => c.id === JORGE)!;
    jorge.email = "new@x.test";
    const refused = await doUnlink();
    expect(refused.status).toBe(409);
    expect((await refused.json()).error).toMatch(/already Jorge Tan's by its email/);
    jorge.email = "jorge@x.test";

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

describe("Unlink: offered only when the link changed whose Result it is", () => {
  const offered = async () => (await staffLinkedIds(supabaseAdmin() as never, [RID])).has(RID);

  it.each([
    ["by its own customer_id", { customer_id: JORGE, customer_email: "jorge@x.test" }],
    ["by its email, with no customer_id", { customer_email: "jorge@x.test" }],
    ["by its email written another way", { customer_email: " Jorge@X.test" }],
  ])("a Result already the account's %s, linked to say who it's for: not offered, and refused", async (_, row) => {
    h.db.mp_config_responses = [draft(row)];
    expect((await linkTo(JORGE, { pillowFor: { sleeperId: ANA } })).status).toBe(200);
    expect(h.db.admin_audit_log!.at(-1)).toMatchObject({ action: "result.customer_link", after: { customer_id: JORGE } });
    const linked = structuredClone(rowOf());

    expect(await offered()).toBe(false);
    const looked = await look();
    expect(looked.status).toBe(409);
    expect((await looked.json()).error).toBe("Its link didn't change whose Result it is, so there's nothing to unlink.");
    expect((await doUnlink()).status).toBe(409);
    expect(rowOf()).toEqual(linked);
  });

  it("a real link, then a change of who it's for on the same account: offered, and unlinks back to before the first", async () => {
    const before = structuredClone(rowOf());
    await linkTo(JORGE);
    expect(await offered()).toBe(true);
    await linkTo(JORGE, { pillowFor: { sleeperId: ANA } });
    expect(await offered()).toBe(true);
    expect((await look()).status).toBe(200);
    expect((await doUnlink()).status).toBe(200);
    expect(rowOf()).toEqual(before);
    expect(await offered()).toBe(false);
  });

  it("a Result another account's by its customer_id, even with this account's email, linked to this one: offered", async () => {
    h.db.mp_config_responses = [draft({ customer_id: GUEST, customer_email: "jorge@x.test" })];
    await linkTo(JORGE);
    expect(await offered()).toBe(true);
    expect((await look()).status).toBe(200);
  });
});

describe("Link: its Audit Log entry can't be written", () => {
  it("the link still goes through, and Staff are told it can't be unlinked from here and to tell the owner", async () => {
    const plain = await linkTo(JORGE);
    expect(await plain.json()).toMatchObject({ ok: true, notice: null });

    h.db.mp_config_responses = [draft()];
    h.db.admin_audit_log = [];
    h.auditDown = true;
    const res = await linkTo(JORGE, { pillowFor: { sleeperId: ANA } });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      customerId: JORGE,
      notice: "Its Audit Log entry couldn't be written, so it can't be unlinked from here. Tell the owner.",
    });
    expect(rowOf()).toMatchObject({ customer_id: JORGE, customer_email: "jorge@x.test" });
    h.auditDown = false;
    expect((await staffLinkedIds(supabaseAdmin() as never, [RID])).has(RID)).toBe(false);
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

  it("when the second build changed meanwhile, neither is unlinked and nothing is audited", async () => {
    await linkTo(JORGE, {}, ANCHOR);
    const audits = h.db.admin_audit_log!.length;
    h.beforeRpc = () => void (rowOf(COMPANION).updated_at = "2026-12-18T09:00:00.000Z");
    const linked = structuredClone(h.db.mp_config_responses);
    const res = await doUnlink(ANCHOR);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(CHANGED);
    expect(h.db.mp_config_responses!.map((r) => r.customer_id)).toEqual([JORGE, JORGE]);
    expect(rowOf(ANCHOR)).toEqual(linked!.find((r) => r.id === ANCHOR));
    expect(h.db.admin_audit_log).toHaveLength(audits);
  });

  it("the link's marks come off both builds", async () => {
    await linkTo(JORGE, {}, ANCHOR);
    expect(rowOf(ANCHOR).data).toMatchObject({ linkedEmail: "jorge@x.test" });
    expect(rowOf(COMPANION).data).toMatchObject({ linkedEmail: "jorge@x.test" });
    expect((await doUnlink(ANCHOR)).status).toBe(200);
    for (const id of [ANCHOR, COMPANION]) {
      expect(rowOf(id).data).not.toHaveProperty("linkedEmail");
      expect(rowOf(id).data).not.toHaveProperty("linkedPhone");
    }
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
    expect(await res.json()).toMatchObject({ ok: true, customerId: GUEST, orderNumber: "1043", pointsTaken: 310, notice: null });
    expect(orderRow()).toMatchObject({ customer_id: GUEST, email: "guest@x.test", phone: "+6591234567" });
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

  it("when the database is down, nothing moves: never half moved", async () => {
    await linkTo(JORGE);
    pay([RID], { earned: 300 });
    const linked = structuredClone(rowOf());
    h.rpcDown = true;

    const res = await doUnlink();
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("Unlink didn't go through, and nothing changed: database down. Try again.");
    expect(rowOf()).toEqual(linked);
    expect(orderRow().customer_id).toBe(JORGE);
    expect(available(JORGE)).toBe(1300);
    expect(h.db.admin_audit_log!.some((a) => a.action === "result.customer_unlink")).toBe(false);
  });

  it("a reply lost after it went through: Staff are told it did, and its Audit Log entry and stats are written", async () => {
    await linkTo(JORGE);
    pay([RID], { earned: 300, named: 10 });
    h.replyLost = true;

    const res = await doUnlink();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, customerId: GUEST, orderNumber: "1043", pointsTaken: 310 });
    expect(body.notice).toBe("The database didn't confirm it, but it went through: Order 1043 is on guest@x.test's account.");
    expect(orderRow().customer_id).toBe(GUEST);
    expect(rowOf()).toMatchObject({ customer_id: null, customer_email: "guest@x.test" });
    expect(h.db.admin_audit_log!.at(-1)).toMatchObject({ action: "result.customer_unlink", after: { points: { taken: 310 } } });
    expect(h.stats.sort()).toEqual([GUEST, JORGE].sort());
  });

  it("a reply lost when it didn't go through: nothing changed, and Staff are told so", async () => {
    await linkTo(JORGE);
    pay([RID], { earned: 300 });
    h.replyLost = true;
    h.beforeRpc = () => void (rowOf().updated_at = "2026-12-18T09:00:00.000Z");

    const res = await doUnlink();
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/^Unlink didn't go through, and nothing changed/);
    expect(orderRow().customer_id).toBe(JORGE);
    expect(h.db.admin_audit_log!.some((a) => a.action === "result.customer_unlink")).toBe(false);
  });

  it("a reply lost and nothing readable: Staff are told it isn't known, to check before trying again", async () => {
    await linkTo(JORGE);
    pay([RID], { earned: 300 });
    h.replyLost = true;
    h.afterRpc = () => void (h.readsDown = true);

    const res = await doUnlink();
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/isn't known whether Unlink went through. Reload the Result and check it/);
  });

  it("an Audit Log entry that can't be written: it still went through, and Staff are told to tell the owner", async () => {
    await linkTo(JORGE);
    pay([RID], { earned: 300 });
    h.auditDown = true;

    const res = await doUnlink();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, orderNumber: "1043", pointsTaken: 300 });
    expect(body.notice).toBe("Its Audit Log entry couldn't be written, so there's no record of who unlinked it. Tell the owner.");
    expect(orderRow().customer_id).toBe(GUEST);
  });

  it.each([
    ["rma_requests", { order_id: ORDER }, "a return request"],
    ["readjustment_bookings", { order_item_id: "line-0" }, "a readjustment booking"],
    ["readjustment_bookings", { fee_order_id: ORDER }, "a readjustment booking"],
    ["product_reviews", { order_id: ORDER }, "a Shop review"],
    ["customer_review_requests", { order_id: ORDER }, "a review request sent"],
  ])("is refused while %s ties the Order to the account (%o)", async (table, row, what) => {
    await linkTo(JORGE);
    pay([RID], { earned: 300 });
    h.db[table] = [{ id: "tied-1", customer_id: JORGE, ...row }];
    const linked = structuredClone(rowOf());

    for (const res of [await look(), await doUnlink()]) {
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe(
        `Order 1043 has ${what} on Jorge Tan's account, which would stay there without its Order, so it can't be unlinked. Ask the owner to move it by hand.`,
      );
    }
    expect(rowOf()).toEqual(linked);
    expect(orderRow().customer_id).toBe(JORGE);
  });

  it("the database refuses a tie that appears after the preview: nothing moves", async () => {
    await linkTo(JORGE);
    pay([RID], { earned: 300 });
    h.beforeRpc = () => void (h.db.rma_requests = [{ id: "rma-1", order_id: ORDER, customer_id: JORGE }]);
    const res = await doUnlink();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/^Order 1043 has a return request/);
    expect(orderRow().customer_id).toBe(JORGE);
    expect(rowOf().customer_id).toBe(JORGE);
  });

  it("its phone and shipping address stay as they are: only the account and email move", async () => {
    await linkTo(JORGE);
    pay([RID], { earned: 300 });
    expect((await doUnlink()).status).toBe(200);
    expect(orderRow()).toMatchObject({ customer_id: GUEST, email: "guest@x.test", phone: "+6591234567", shipping_address: { line1: "1 Ada Road" } });
  });
});

describe("Unlink: while its Order is being made", () => {
  const ACCEPTING =
    "This Result's Order is being made right now: it was accepted and its Order isn't finished. Once it is (or Finish this Order has run), unlink it.";

  it("is refused for a Result accepted with no Order yet: its accept or capture is making the Order", async () => {
    await linkTo(JORGE);
    Object.assign(rowOf(), { status: "accepted", payment_intent_id: "pi_1", authorized_amount: 120 });
    const linked = structuredClone(rowOf());
    for (const res of [await look(), await doUnlink()]) {
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe(ACCEPTING);
    }
    expect(rowOf()).toEqual(linked);
  });

  it("is refused for a Result accepted whose Order is made but not yet captured: the accept is still finishing it", async () => {
    await linkTo(JORGE);
    pay([RID], { earned: 200 });
    rowOf().status = "accepted";
    const linked = structuredClone(rowOf());
    const ledger = structuredClone(h.db.points_ledger);
    for (const res of [await look(), await doUnlink()]) {
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe(ACCEPTING);
    }
    expect(rowOf()).toEqual(linked);
    expect(orderRow()).toMatchObject({ customer_id: JORGE, email: "jorge@x.test" });
    expect(h.db.points_ledger).toEqual(ledger);
  });

  it("is refused by the database when the accept claims it after the preview", async () => {
    await linkTo(JORGE);
    Object.assign(rowOf(), { status: "assigned", payment_intent_id: "pi_1", authorized_amount: 120, customer_email: "jorge@x.test" });
    h.beforeRpc = () => void (rowOf().status = "accepted");
    const res = await doUnlink();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(ACCEPTING);
    expect(rowOf().customer_id).toBe(JORGE);
  });
});

describe("Unlink: a Result that had no email before the link", () => {
  it.each([
    ["a card hold", { status: "held", payment_intent_id: "pi_1", authorized_amount: 120 }],
    ["an assigned build", { status: "assigned", payment_intent_id: "pi_1", authorized_amount: 120, assigned_at: "2026-12-11T00:00:00.000Z" }],
  ])("is refused once it is past Dropped (%s): it would be left with no one", async (_, state) => {
    h.db.mp_config_responses = [draft({ customer_email: null, customer_phone: null, data: { name: "Walk in" }, source: "manual" })];
    await linkTo(JORGE);
    Object.assign(rowOf(), state);
    const linked = structuredClone(rowOf());

    const res = await doUnlink();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(
      "This Result had no email before it was linked, and only a Result still in Dropped can go back to no one. It's past Dropped now, so it stays with Jorge Tan.",
    );
    expect(rowOf()).toEqual(linked);
  });

  it.each([
    ["a draft that stopped", {}],
    ["a declined build", { status: "declined" }],
    ["an expired hold", { status: "expired", payment_intent_id: "pi_1", authorized_amount: 120 }],
    ["a cancelled build", { status: "cancelled" }],
  ])("goes back to no one while it is still in Dropped (%s)", async (_, state) => {
    h.db.mp_config_responses = [draft({ customer_email: null, customer_phone: null, data: { name: "Walk in" }, source: "manual" })];
    await linkTo(JORGE);
    Object.assign(rowOf(), state);
    const res = await doUnlink();
    expect(res.status).toBe(200);
    expect(rowOf()).toMatchObject({ customer_id: null, customer_email: null });
  });
});

describe("Unlink: marketing email consent the link gave", () => {
  it("the link records the account's consent before it changed it, and the Unlink confirm says it stays", async () => {
    await linkTo(JORGE, { marketingEmail: true });
    const entry = h.db.admin_audit_log!.at(-1)!;
    expect(entry.before).toMatchObject({ account_marketing_email: "not_subscribed" });
    expect(entry.after).toMatchObject({ marketing_box: true, account_marketing_email: "subscribed" });
    expect(await (await look()).json()).toMatchObject({ consentStays: true });

    expect((await doUnlink()).status).toBe(200);
    expect(h.db.customers!.find((c) => c.id === JORGE)!.marketing_email).toBe("subscribed");
    expect(h.db.admin_audit_log!.at(-1)!.after).toMatchObject({ consent_kept: true });
  });

  it("says nothing when the box was left clear, or the account was subscribed already", async () => {
    await linkTo(JORGE);
    expect(h.db.admin_audit_log!.at(-1)!.before).not.toHaveProperty("account_marketing_email");
    expect(await (await look()).json()).toMatchObject({ consentStays: false });

    h.db.customers!.find((c) => c.id === JORGE)!.marketing_email = "subscribed";
    h.db.mp_config_responses = [draft()];
    h.db.admin_audit_log = [];
    await linkTo(JORGE, { marketingEmail: true });
    expect(h.db.admin_audit_log!.at(-1)!.before).toMatchObject({ account_marketing_email: "subscribed" });
    expect(await (await look()).json()).toMatchObject({ consentStays: false });
  });

  it("a link from before consent was recorded that ticked the box: the confirm says it stays", async () => {
    h.db.mp_config_responses = [draft({ customer_id: JORGE, customer_email: "jorge@x.test" })];
    h.db.admin_audit_log = [
      {
        id: "audit-old",
        action: "result.customer_link",
        entity_type: "result",
        entity_id: RID,
        before: { customer_id: null, customer_email: "guest@x.test", customer_phone: "+6588887777", pillowFor: "self" },
        after: { customer_id: JORGE, customer_email: "jorge@x.test", marketing_box: true },
        created_at: "2026-12-11T00:00:00.000Z",
      },
    ];
    expect(await (await look()).json()).toMatchObject({ consentStays: true });
  });
});

describe("Unlink: the link's marks", () => {
  it("are recorded by the link, and come off with it", async () => {
    h.db.mp_config_responses = [draft({ customer_phone: null })];
    await linkTo(JORGE);
    expect(rowOf().data).toMatchObject({ linkedEmail: "jorge@x.test", linkedPhone: "+6590000000" });
    expect(h.db.admin_audit_log!.at(-1)!.before).not.toHaveProperty("linkedEmail");
    expect((await doUnlink()).status).toBe(200);
    expect(rowOf().data).toEqual({ name: "Ada", configurator: "full", pillowFor: "self" });
  });

  it("a mark from an earlier link to another account comes back with it", async () => {
    const ROSE = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    h.db.customers!.push({ id: ROSE, email: "rose@x.test", first_name: "Rose", last_name: null, phone: null, marketing_email: "not_subscribed" });
    await linkTo(ROSE);
    expect(rowOf().data).toMatchObject({ linkedEmail: "rose@x.test" });
    await linkTo(JORGE);
    expect(h.db.admin_audit_log!.at(-1)!.before).toMatchObject({ linkedEmail: "rose@x.test" });
    expect((await doUnlink()).status).toBe(200);
    expect(rowOf()).toMatchObject({ customer_id: ROSE, customer_email: "rose@x.test", data: { linkedEmail: "rose@x.test" } });
  });
});
