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

const accept = () =>
  POST(
    new Request(`https://x.test/api/results/${ID}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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

const topUpEmail = async () => {
  const res = await accept();
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ needsTopUp: true, topUpAmount: 110 });
  expect(h.createTopUpCheckout).toHaveBeenCalledOnce();
  return h.createTopUpCheckout.mock.calls[0][0].customerEmail;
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
    pricing: { goods: 100, services: 0, subtotal: 100, discount: 0, shipping: 10, tax: 0, total: 110 },
    serviceLines: [],
    basePrice: 90,
    shortages: [],
    nameByItem: new Map(),
    fillingPlacements: [],
  });
});

describe("POST /api/results/[id]/accept — the top-up checkout's email (owner, 2026-12-18)", () => {
  it("fills in the Result's own email", async () => {
    expect(await topUpEmail()).toBe("mum@x.test");
  });

  it("leaves out an email a Staff link gave when the caller holds only the token", async () => {
    h.db.mp_config_responses = [assignedRow(linkedToGrace)];
    expect(await topUpEmail()).toBe("");
  });

  it("fills in the linked email for the account holder signed in", async () => {
    h.db.mp_config_responses = [assignedRow(linkedToGrace)];
    h.user = { id: "u-grace" };
    expect(await topUpEmail()).toBe("grace@x.test");
  });

  it("fills in the linked email for Staff", async () => {
    h.db.mp_config_responses = [assignedRow(linkedToGrace)];
    h.staff = true;
    expect(await topUpEmail()).toBe("grace@x.test");
  });
});
