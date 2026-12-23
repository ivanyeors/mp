import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  writes: [] as Array<{ table: string; op: string }>,
  failCustomers: false,
  failSleepers: false,
  failInsert: new Set<string>(),
  failUpdate: null,
  onInsert: null,
  atSleeperWrite: null,
  staff: false,
  user: null as null | { id: string },
  createTopUpCheckout: vi.fn(),
  loadAssignedBuild: vi.fn(),
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeFrom } = await import("./result-db.fake");
  return { supabaseAdmin: () => ({ from: fakeFrom(h) }) };
});
vi.mock("@/lib/stripe/client", () => ({ getStripe: () => ({}) }));
vi.mock("@/lib/authorization-hold", async (orig) => ({
  ...(await orig<typeof import("@/lib/authorization-hold")>()),
  createTopUpCheckout: h.createTopUpCheckout,
}));
vi.mock("@/lib/auth/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/admin")>()),
  requireAnyAdmin: async () => (h.staff ? null : new Response(null, { status: 403 })),
}));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => h.user }));
vi.mock("@/lib/results/assigned-build", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/results/assigned-build")>()),
  loadAssignedBuild: h.loadAssignedBuild,
}));

const { POST } = await import("@/app/api/results/[id]/accept/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TOKEN = "11111111-1111-4111-8111-111111111111";
const GRACE = "c-grace";

const accept = (cookie?: string) =>
  POST(
    new Request(`https://x.test/api/results/${ID}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ token: TOKEN }),
    }),
    { params: Promise.resolve({ id: ID }) },
  );

const assignedRow = (extra: Row = {}): Row => ({
  id: ID,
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
  authorized_amount: null,
  final_amount: null,
  currency: "SGD",
  payment_intent_id: null,
  topup_payment_intent_id: null,
  topup_paid_at: null,
  customer_email: "mum@x.test",
  customer_id: null,
  access_token: TOKEN,
  order_id: null,
  data: {},
  ...extra,
});

const linkedToGrace = { customer_email: "grace@x.test", customer_id: GRACE, data: { linkedEmail: "grace@x.test" } };

type TopUpCall = { customerEmail: string; successUrl: string; cancelUrl: string; idempotencyKey: string };

const topUp = async (cookie?: string): Promise<TopUpCall> => {
  const res = await accept(cookie);
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ needsTopUp: true });
  return h.createTopUpCheckout.mock.calls.at(-1)![0] as TopUpCall;
};

beforeEach(() => {
  vi.clearAllMocks();
  h.db = {
    mp_config_responses: [assignedRow()],
    customers: [{ id: GRACE, email: "grace@x.test", auth_user_id: "u-grace" }],
  };
  h.staff = false;
  h.user = null;
  h.createTopUpCheckout.mockResolvedValue({ url: "https://checkout.test/s", sessionId: "cs_1" });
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

describe("POST /api/results/[id]/accept — the Balance payment checkout is the same for every caller (01b)", () => {
  it("fills in the Result's own email", async () => {
    expect((await topUp()).customerEmail).toBe("mum@x.test");
  });

  it("never puts an email a Staff link gave on it, so the token holder, the account holder and Staff share one key", async () => {
    h.db.mp_config_responses = [assignedRow(linkedToGrace)];
    const byToken = await topUp();
    h.user = { id: "u-grace" };
    const byGrace = await topUp();
    h.user = null;
    h.staff = true;
    const byStaff = await topUp();

    for (const call of [byToken, byGrace, byStaff]) expect(call.customerEmail).toBe("");
    expect(byGrace).toEqual(byToken);
    expect(byStaff).toEqual(byToken);
  });

  it("returns to the status page with no language in the address, so a caller's language cannot change the key", async () => {
    const english = await topUp("mp_lang=en-US");
    const chinese = await topUp("mp_lang=zh-CN");
    expect(chinese).toEqual(english);
    expect(english.successUrl).toMatch(new RegExp(`^https?://[^/]+/results/${ID}\\?token=${TOKEN}&topup_session_id=\\{CHECKOUT_SESSION_ID\\}$`));
    expect(english.cancelUrl).toMatch(new RegExp(`^https?://[^/]+/results/${ID}\\?token=${TOKEN}$`));
  });

  it("keys the checkout by what it asks Stripe for, so a different amount gets a new key", async () => {
    const first = await topUp();
    h.loadAssignedBuild.mockResolvedValue({
      ...(await h.loadAssignedBuild.getMockImplementation()?.()),
      pricing: { goods: 120, services: 0, subtotal: 120, lineDiscounts: 0, discount: 0, shipping: 10, tax: 0, total: 130 },
    });
    const larger = await topUp();
    expect(larger.idempotencyKey).not.toBe(first.idempotencyKey);
    expect(first.idempotencyKey).toMatch(new RegExp(`^result-topup-${ID}-[0-9a-f]{64}$`));
  });

  it("answers a Stripe refusal with a message, not a crash", async () => {
    h.createTopUpCheckout.mockRejectedValue(new Error("Keys for idempotent requests can only be used with the same parameters"));
    const res = await accept();
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: expect.any(String) });
  });
});

describe("POST /api/results/[id]/accept — a Result Staff already recorded as paid in store", () => {
  it("MONEY: sends the customer to that paid Order and opens no payment page", async () => {
    h.db.mp_config_responses = [assignedRow({ status: "captured", order_id: "order-in-store", payment_intent_id: null })];
    const res = await accept();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, status: "captured", orderId: "order-in-store" });
    expect(h.createTopUpCheckout).not.toHaveBeenCalled();
    expect(h.db.mp_config_responses[0]).toMatchObject({ status: "captured", order_id: "order-in-store", topup_paid_at: null });
  });

  it("MONEY: opens no payment page while its in-store Order still waits to be marked paid", async () => {
    h.db.mp_config_responses = [assignedRow({ status: "awaiting_payment", order_id: "order-in-store", payment_intent_id: null })];
    const res = await accept();
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ orderId: "order-in-store" });
    expect(h.createTopUpCheckout).not.toHaveBeenCalled();
  });
});
