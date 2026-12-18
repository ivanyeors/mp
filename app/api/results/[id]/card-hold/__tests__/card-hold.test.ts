import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";

const h = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  createHoldCheckout: vi.fn(),
  staff: false,
}));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: () => {
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      const run = () => [...h.rows.values()].filter((r) => filters.every((f) => f(r))).map((r) => ({ ...r }));
      const b = {
        select: () => b,
        eq: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(resolve),
      };
      return b;
    },
  }),
}));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/auth/admin", async () => {
  const { NextResponse: R } = await import("next/server");
  return { requireAnyAdmin: async () => (h.staff ? null : R.json({ error: "Unauthorized" }, { status: 401 })) };
});
vi.mock("@/lib/authorization-hold", () => ({ createHoldCheckout: h.createHoldCheckout }));

const { POST } = await import("@/app/api/results/[id]/card-hold/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COMPANION = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TOKEN = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-14T12:00:00.000Z");

const pillow = {
  id: ID,
  status: "held",
  payment_intent_id: null,
  authorized_amount: 450,
  currency: "SGD",
  customer_email: "ada@x.test",
  customer_id: null,
  access_token: TOKEN,
  product_type: "pillow",
  suggested_size: "S",
  suggested_tier: "premium",
  suggested_length: null,
  paired_build_id: null,
  updated_at: "2026-12-14T09:00:00.000Z",
};

const post = (token: string | null = TOKEN) =>
  POST(
    new Request(`https://x.test/api/results/${ID}/card-hold`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(token ? { token } : {}),
    }),
    { params: Promise.resolve({ id: ID }) },
  );

beforeEach(() => {
  resetRateLimits();
  vi.clearAllMocks();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  h.staff = false;
  h.rows.clear();
  h.rows.set(ID, { ...pillow });
  h.createHoldCheckout.mockResolvedValue({ sessionId: "cs_1", url: "https://stripe.test/cs_1" });
});

describe("POST /api/results/[id]/card-hold", () => {
  it("opens a card page for the stored quote, never an amount from the browser", async () => {
    const res = await post();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, checkoutUrl: "https://stripe.test/cs_1" });
    expect(h.createHoldCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 450, currency: "SGD", resultId: ID, metadata: { result_id: ID } }),
    );
  });

  it("puts a paired Mbolster on the same hold", async () => {
    h.rows.set(ID, { ...pillow, paired_build_id: ID });
    h.rows.set(COMPANION, {
      ...pillow,
      id: COMPANION,
      product_type: "bolster",
      suggested_length: "short",
      authorized_amount: 130,
      paired_build_id: ID,
    });
    expect((await post()).status).toBe(200);
    expect(h.createHoldCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 580,
        metadata: { result_id: ID, paired_result_id: COMPANION, paired_result_amount: "130" },
      }),
    );
  });

  it("refuses someone without the Result's link", async () => {
    expect((await post("22222222-2222-4222-8222-222222222222")).status).toBe(403);
    expect((await post(null)).status).toBe(403);
    expect(h.createHoldCheckout).not.toHaveBeenCalled();
  });

  it("refuses a Result that already has a card", async () => {
    h.rows.set(ID, { ...pillow, payment_intent_id: "pi_1" });
    expect((await post()).status).toBe(409);
    expect(h.createHoldCheckout).not.toHaveBeenCalled();
  });

  it("refuses a Result that was submitted with no card asked for", async () => {
    h.rows.set(ID, { ...pillow, authorized_amount: null });
    expect((await post()).status).toBe(409);
  });

  it("refuses once the link is seven days old", async () => {
    h.rows.set(ID, { ...pillow, updated_at: "2026-12-07T11:59:00.000Z" });
    expect((await post()).status).toBe(410);
    expect(h.createHoldCheckout).not.toHaveBeenCalled();
  });

  it("fills in the Result's own email on the card page", async () => {
    expect((await post()).status).toBe(200);
    expect(h.createHoldCheckout).toHaveBeenCalledWith(expect.objectContaining({ customerEmail: "ada@x.test" }));
  });

  it("leaves an email a Staff link gave the Result off the card page for whoever holds the link (owner, 2026-12-18)", async () => {
    const linked = { customer_id: "cccccccc-cccc-4ccc-8ccc-0000000000aa", customer_email: "grace@x.test", data: { linkedEmail: "grace@x.test" } };
    h.rows.set(ID, { ...pillow, ...linked });
    expect((await post()).status).toBe(200);
    expect(h.createHoldCheckout).toHaveBeenLastCalledWith(expect.objectContaining({ customerEmail: "" }));

    h.staff = true;
    expect((await post()).status).toBe(200);
    expect(h.createHoldCheckout).toHaveBeenLastCalledWith(expect.objectContaining({ customerEmail: "grace@x.test" }));
  });
});
