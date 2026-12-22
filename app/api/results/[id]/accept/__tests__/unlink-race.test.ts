import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminContext } from "@/lib/auth/admin";
import { tick } from "./result-db.fake";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  writes: [] as Array<{ table: string; op: string }>,
  failCustomers: false,
  failSleepers: false,
  failInsert: new Set<string>(),
  failUpdate: null as null | ((table: string, patch: Row) => string | null),
  onInsert: null as null | ((table: string) => void | Promise<void>),
  atSleeperWrite: null as null | { stockRows: number; resultOrderId: unknown },
  piStatus: "requires_capture",
  rpcReached: null as null | (() => void),
  rpcGate: null as null | Promise<void>,
  captureHold: vi.fn(),
  loadAssignedBuild: vi.fn(),
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeFrom } = await import("./result-db.fake");
  const { unlinkResultRpc } = await import("@/lib/results/__tests__/unlink-result.fake");
  const query = fakeFrom(h);
  const asRead = <T,>(v: T): T => structuredClone(v);
  const from = (table: string) => {
    const q = query(table);
    const { maybeSingle, single, then } = q;
    q.maybeSingle = async () => asRead(await maybeSingle());
    q.single = async () => asRead(await single());
    q.then = (res, rej) => then((v) => res(asRead(v)), rej);
    return q;
  };
  return {
    supabaseAdmin: () => ({
      from,
      rpc: async (name: string, args: Row) => {
        if (name !== "unlink_result") return { data: null, error: { message: `no rpc ${name}` } };
        h.rpcReached?.();
        await h.rpcGate;
        return unlinkResultRpc(args, h.db);
      },
    }),
  };
});
vi.mock("@/lib/stripe/client", () => ({
  getStripe: () => ({
    paymentIntents: { retrieve: async (id: string) => ({ id, status: h.piStatus }) },
    checkout: { sessions: { retrieve: vi.fn() } },
  }),
}));
vi.mock("@/lib/authorization-hold", async (orig) => ({
  ...(await orig<typeof import("@/lib/authorization-hold")>()),
  captureHold: h.captureHold,
  createTopUpCheckout: vi.fn(),
}));
vi.mock("@/lib/results/access", () => ({
  authorizeResultAccess: async () => true,
  resultEmailForCaller: async (row: { customer_email: string | null }) => row.customer_email,
}));
vi.mock("@/lib/results/assigned-build", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/results/assigned-build")>()),
  loadAssignedBuild: h.loadAssignedBuild,
}));
vi.mock("@/lib/commissions/ledger", () => ({ createHeldCommissionsForOrder: vi.fn() }));
vi.mock("@/lib/milestones/ledger", () => ({ applyMilestoneProgress: vi.fn() }));
vi.mock("@/lib/ecommerce/money-ledger", () => ({ recordLedgerEntry: vi.fn(), rollupOrderMoney: vi.fn() }));
vi.mock("@/lib/email/partner", () => ({ sendReferralEarnedEmail: vi.fn() }));
vi.mock("@/lib/ecommerce/discounts", () => ({ incrementCouponUsage: vi.fn() }));

const { POST } = await import("@/app/api/results/[id]/accept/route");
const { unlinkResult } = await import("@/lib/results/customer-unlink");
const { supabaseAdmin } = await import("@/lib/supabase/server");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TOKEN = "11111111-1111-4111-8111-111111111111";
const JORGE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SAVED_AT = "2026-12-12T02:00:00.000Z";
const STAFF = { userId: "u-1", email: "staff@x.test", permissions: new Set(["results", "customers-edit"]) } as unknown as AdminContext;

const ACCEPTING =
  "This Result's Order is being made right now: it was accepted and its Order isn't finished. Once it is (or Finish this Order has run), unlink it.";

const accept = () =>
  POST(
    new Request(`https://x.test/api/results/${ID}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: TOKEN }),
    }),
    { params: Promise.resolve({ id: ID }) },
  );
const unlink = () => unlinkResult(supabaseAdmin(), STAFF, ID);

const result = () => h.db.mp_config_responses[0]!;
const theOrder = () => {
  expect(h.db.orders).toHaveLength(1);
  return h.db.orders[0]!;
};
const accountOf = (row: Row) =>
  row.customer_id ?? h.db.customers.find((c) => c.email === String(row.customer_email).toLowerCase())?.id ?? null;

function sameAccount() {
  const order = theOrder();
  expect(result().order_id).toBe(order.id);
  expect(order.customer_id).toBe(accountOf(result()));
  expect(order.email).toBe(result().customer_email);
}

const linkedRow = (): Row => ({
  id: ID,
  paired_build_id: null,
  status: "assigned",
  source: "online_purchase",
  product_type: "pillow",
  assigned_size: "M",
  assigned_tier: "premium",
  assigned_length: null,
  filling_template_id: 7,
  preference_lines: [],
  addon_lines: [],
  shipping_method: "standard",
  shipping_address: { line1: "1 Road", city: "Singapore", postal_code: "000001", country: "SG" },
  authorized_amount: 120,
  final_amount: null,
  currency: "SGD",
  payment_intent_id: "pi_hold",
  topup_payment_intent_id: null,
  topup_paid_at: null,
  created_at: SAVED_AT,
  assigned_at: SAVED_AT,
  updated_at: SAVED_AT,
  customer_id: JORGE,
  customer_email: "jorge@x.test",
  customer_phone: "+6590000000",
  access_token: TOKEN,
  order_id: null,
  partner_id: null,
  ref_code: null,
  attribution_source: null,
  data: { name: "Ada", linkedEmail: "jorge@x.test" },
});

beforeEach(() => {
  vi.clearAllMocks();
  h.db = {
    mp_config_responses: [linkedRow()],
    customers: [{ id: JORGE, email: "jorge@x.test", first_name: "Jorge", last_name: "Tan", phone: "+6590000000", marketing_email: "not_subscribed" }],
    admin_audit_log: [
      {
        entity_id: ID,
        entity_type: "result",
        action: "result.customer_link",
        before: { customer_id: null, customer_email: "ada@x.test", customer_phone: "+6588887777" },
        after: { customer_id: JORGE, customer_email: "jorge@x.test", marketing_box: false },
        created_at: "2026-12-12T03:00:00.000Z",
      },
    ],
  };
  h.writes = [];
  h.failCustomers = false;
  h.failSleepers = false;
  h.failInsert = new Set();
  h.failUpdate = null;
  h.onInsert = null;
  h.atSleeperWrite = null;
  h.piStatus = "requires_capture";
  h.rpcReached = null;
  h.rpcGate = null;
  h.captureHold.mockImplementation(async () => {
    await tick();
    h.piStatus = "succeeded";
  });
  h.loadAssignedBuild.mockResolvedValue({
    ok: true,
    lines: [{ item_id: 1, quantity: 1, role: "composed" }],
    cogs: 30,
    pricing: { goods: 100, services: 0, subtotal: 100, lineDiscounts: 0, discount: 0, shipping: 10, tax: 0, total: 110 },
    serviceLines: [],
    basePrice: 90,
    shortages: [],
    nameByItem: new Map(),
    fillingPlacements: [],
  });
});

describe("Unlink and an accept on the same Result never leave the Order and the Result on different accounts", () => {
  it("Unlink before the accept claims the Result: the Order is made for the earlier email, not the account", async () => {
    const build = await h.loadAssignedBuild();
    let unlinked: Awaited<ReturnType<typeof unlink>> | null = null;
    h.loadAssignedBuild.mockImplementationOnce(async () => {
      unlinked = await unlink();
      return build;
    });

    const res = await accept();
    expect(unlinked!.status).toBe(200);
    expect(res.status).toBe(200);
    expect(result()).toMatchObject({ status: "captured", customer_id: null, customer_email: "ada@x.test" });
    expect(theOrder()).toMatchObject({ email: "ada@x.test" });
    expect(theOrder().customer_id).not.toBe(JORGE);
    sameAccount();
  });

  it("Unlink after the accept claims the Result: Unlink is refused, and both stay on the account", async () => {
    let unlinked: Awaited<ReturnType<typeof unlink>> | null = null;
    h.captureHold.mockImplementationOnce(async () => {
      unlinked = await unlink();
      await tick();
      h.piStatus = "succeeded";
    });

    const res = await accept();
    expect(unlinked).toEqual({ status: 409, body: { error: ACCEPTING } });
    expect(res.status).toBe(200);
    expect(result()).toMatchObject({ status: "captured", customer_id: JORGE, customer_email: "jorge@x.test" });
    expect(theOrder()).toMatchObject({ customer_id: JORGE, email: "jorge@x.test" });
    sameAccount();
  });

  it("Unlink after the accept made and reserved its Order, before it is captured: refused, and both stay on the account", async () => {
    let unlinked: Awaited<ReturnType<typeof unlink>> | null = null;
    h.onInsert = async (table) => {
      if (table !== "order_items" || unlinked) return;
      expect(result()).toMatchObject({ status: "accepted", order_id: theOrder().id });
      unlinked = await unlink();
    };

    const res = await accept();
    expect(unlinked).toEqual({ status: 409, body: { error: ACCEPTING } });
    expect(res.status).toBe(200);
    expect(result()).toMatchObject({ status: "captured", customer_id: JORGE, customer_email: "jorge@x.test" });
    expect(theOrder()).toMatchObject({ customer_id: JORGE, email: "jorge@x.test" });
    sameAccount();
  });

  it("Unlink planned before the claim, written after it: the database refuses it, and both stay on the account", async () => {
    const build = await h.loadAssignedBuild();
    let open: () => void = () => undefined;
    h.rpcGate = new Promise<void>((resolve) => (open = resolve));
    let pending: ReturnType<typeof unlink> | null = null;
    h.loadAssignedBuild.mockImplementationOnce(async () => {
      const reached = new Promise<void>((resolve) => (h.rpcReached = resolve));
      pending = unlink();
      await reached;
      return build;
    });
    h.captureHold.mockImplementationOnce(async () => {
      open();
      expect(await pending).toEqual({ status: 409, body: { error: ACCEPTING } });
      h.piStatus = "succeeded";
    });

    const res = await accept();
    expect(res.status).toBe(200);
    expect(result()).toMatchObject({ customer_id: JORGE, customer_email: "jorge@x.test" });
    sameAccount();
  });
});
