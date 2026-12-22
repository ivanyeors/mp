import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  denied: null as null | Response,
  current: null as null | { status: string | null; order_id: string | null },
  later: [] as Array<{ status: string | null; order_id: string | null } | null>,
  reads: 0,
  submit: vi.fn(),
  create: vi.fn(),
  send: vi.fn(),
  audit: vi.fn(),
  studio: null as null | Record<string, unknown>,
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn(async (permission: string) => (permission === "orders-edit" ? h.denied : null)),
  getAdminContext: vi.fn(async () => ({ userId: "staff-user", email: "staff@mpillow.test", memberId: "m1" })),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: h.audit }));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            h.reads++;
            if (h.reads > 1 && h.later.length) h.current = h.later.shift()!;
            return { data: h.current, error: null };
          },
        }),
      }),
    }),
  }),
}));
vi.mock("@/app/api/results/hold/submit", async (orig) => ({
  ...(await orig<typeof import("@/app/api/results/hold/submit")>()),
  submitResult: h.submit,
}));
vi.mock("@/lib/staff-orders/from-result", () => ({ createOrderFromResult: h.create }));
vi.mock("@/lib/staff-orders/send", () => ({ sendPaymentRequest: h.send }));
vi.mock("@/lib/locations", () => ({ getLocation: vi.fn(async () => h.studio) }));

const { POST } = await import("@/app/api/staff-orders/from-result/route");
const { WINNER_WAIT } = await import("@/lib/staff-orders/waiting-order");
WINNER_WAIT.waitMs = 1;

const RESULT = "a1a1a1a1-0000-4000-8000-000000000001";
const body = (pay: unknown) => ({
  responseId: RESULT,
  email: "ada@example.com",
  phone: "91234567",
  discoverySource: "instagram",
  suggestedSize: "M",
  suggestedTier: "premium",
  preferenceLines: [{ item_id: 1, quantity: 1, category: "cover" }],
  shippingMethodId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  shippingAddress: { recipient: "Ada", line1: "1 Road", city: "SG", postal_code: "123456" },
  fulfilment: "ship",
  pay,
});
const STUDIO_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const selfCollect = (extra: Record<string, unknown> = {}) => {
  const rest: Record<string, unknown> = { ...body("in_store") };
  for (const key of ["shippingMethodId", "shippingAddress", "fulfilment"]) delete rest[key];
  return POST(
    new Request("https://x.test/api/staff-orders/from-result", {
      method: "POST",
      body: JSON.stringify({ ...rest, collectLocationId: STUDIO_ID, ...extra }),
    }),
  );
};
const post = (pay: unknown) =>
  POST(new Request("https://x.test/api/staff-orders/from-result", { method: "POST", body: JSON.stringify(body(pay)) }));

beforeEach(() => {
  vi.clearAllMocks();
  h.denied = null;
  h.current = { status: null, order_id: null };
  h.later = [];
  h.reads = 0;
  h.submit.mockResolvedValue({ ok: true, resultId: RESULT });
  h.create.mockResolvedValue({
    ok: true,
    orderId: "order-1",
    orderNumber: "MP-1",
    token: "11111111-1111-4111-8111-111111111111",
    expiresAt: "2026-12-23T00:00:00.000Z",
    total: 444,
    locale: "en-SG",
    resultIds: [RESULT],
    handOverOnPayment: false,
  });
  h.send.mockResolvedValue({ ok: true, sentTo: "ada@example.com" });
  h.studio = { id: STUDIO_ID, name: "Mpillow Studio", type: "own", address: "1 Studio Rd", postalCode: "111111" };
});

describe("POST /api/staff-orders/from-result", () => {
  it("needs orders-edit", async () => {
    h.denied = NextResponse.json({ error: "You don't have permission to change this" }, { status: 403 });
    expect((await post("link")).status).toBe(403);
    expect(h.submit).not.toHaveBeenCalled();
  });

  it("refuses without saying how it is paid", async () => {
    expect((await post("card")).status).toBe(400);
    expect(h.submit).not.toHaveBeenCalled();
  });

  it.each([
    ["a deferred submit", { deferred: true }],
    ["a card request", { handover: true }],
    ["a partner assist", { partnerAssistCode: "ADA10" }],
  ])("refuses %s before anything is saved", async (_name, extra) => {
    const res = await POST(
      new Request("https://x.test/api/staff-orders/from-result", {
        method: "POST",
        body: JSON.stringify({ ...body("link"), ...extra }),
      }),
    );
    expect(res.status).toBe(400);
    expect(h.submit).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });

  it("Pay: saves the Result in person, makes the Order, sends the Payment request and returns the link", async () => {
    const res = await post("link");
    expect(res.status).toBe(201);
    expect(h.submit.mock.invocationCallOrder[0]).toBeLessThan(h.create.mock.invocationCallOrder[0]);
    expect(h.submit).toHaveBeenCalledWith(expect.any(Request), expect.objectContaining({ responseId: RESULT }), "in_person", null);
    expect(h.create).toHaveBeenCalledWith(expect.anything(), RESULT, { userId: "staff-user", email: "staff@mpillow.test" });
    expect(h.send).toHaveBeenCalledWith(expect.anything(), "order-1", expect.objectContaining({ actorEmail: "staff@mpillow.test" }));
    const json = await res.json();
    expect(json.link.url).toContain("/pay/11111111-1111-4111-8111-111111111111");
    expect(json.order).toEqual({ id: "order-1", order_number: "MP-1", total: 444 });
    expect(json).toMatchObject({ fulfilment: "ship", handOverOnPayment: false });
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "order.staff_create_from_result", entityId: "order-1" }));
  });

  it("Pay in-store: makes the Order, sends nothing and shows no link", async () => {
    const res = await post("in_store");
    expect(res.status).toBe(201);
    expect(h.send).not.toHaveBeenCalled();
    const json = await res.json();
    expect(json.link).toBeNull();
    expect(json.emailed).toBeNull();
  });

  it("a second press is told the Order that already waits for payment", async () => {
    h.current = { status: "awaiting_payment", order_id: "order-1" };
    const res = await post("link");
    expect(res.status).toBe(409);
    expect((await res.json()).orderId).toBe("order-1");
    expect(h.submit).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });

  it("an Order that can't be made sends nothing and says which Result was saved", async () => {
    h.create.mockResolvedValue({ ok: false, status: 409, error: "Not enough stock" });
    const res = await post("link");
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "Not enough stock", resultId: RESULT });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("Self-collect is the default: the studio is passed to the save, no address needed", async () => {
    h.create.mockResolvedValue({ ...(await h.create()), total: 436, handOverOnPayment: true });
    const res = await selfCollect();
    expect(res.status).toBe(201);
    expect(h.submit).toHaveBeenCalledWith(
      expect.any(Request),
      expect.objectContaining({ fulfilment: "self_collect" }),
      "in_person",
      { id: STUDIO_ID, name: "Mpillow Studio", address: "1 Studio Rd", postal_code: "111111" },
    );
    expect(await res.json()).toMatchObject({ fulfilment: "self_collect", handOverOnPayment: true });
  });

  it.each([
    ["a partner clinic", { type: "partner" }],
    ["a studio with no address", { address: null }],
  ])("Self-collect refuses %s", async (_why, extra) => {
    h.studio = { ...h.studio, ...extra };
    expect((await selfCollect()).status).toBe(400);
    expect(h.submit).not.toHaveBeenCalled();
  });

  it("Self-collect with an address is refused before anything is saved", async () => {
    const res = await selfCollect({ shippingAddress: { recipient: "Ada", line1: "1 Road", city: "SG", postal_code: "123456" } });
    expect(res.status).toBe(400);
    expect(h.submit).not.toHaveBeenCalled();
  });

  describe("a press that loses to a concurrent one is sent to the Order that won", () => {
    const LOST = "This Result changed while it was being submitted. Please refresh and try again.";
    const lostSave = () => h.submit.mockResolvedValue(NextResponse.json({ error: LOST }, { status: 409 }));
    const held = { status: "held", order_id: null };
    const waiting = { status: "awaiting_payment", order_id: "order-1" };

    it.each([
      ["its save lost the conditional update", "draft"],
      ["its insert hit the Result the other press inserted", "missing"],
    ] as const)("%s: it waits while the winner is held without an Order, then gets that Order", async (_why, before) => {
      h.current = before === "draft" ? { status: null, order_id: null } : null;
      h.later = [held, held, held, waiting];
      lostSave();
      const res = await post("in_store");
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ orderId: "order-1" });
      expect(h.create).not.toHaveBeenCalled();
      expect(h.send).not.toHaveBeenCalled();
    });

    it("its Order claim lost: it waits for the winner's Order too", async () => {
      h.later = [held, waiting];
      h.create.mockResolvedValue({ ok: false, status: 409, error: "This customisation changed while its order was being made. Reload and try again." });
      const res = await post("link");
      expect(res.status).toBe(409);
      expect((await res.json()).orderId).toBe("order-1");
      expect(h.send).not.toHaveBeenCalled();
    });

    it("the winner never gets an Order: the original 409 is kept, after a bounded wait, with the Result named", async () => {
      h.later = Array.from({ length: 50 }, () => held);
      lostSave();
      const res = await post("in_store");
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: LOST, resultId: RESULT });
      expect(h.reads).toBe(1 + WINNER_WAIT.tries);
    });

    it("a refusal on a Result still a draft is passed on unchanged, without waiting", async () => {
      h.submit.mockResolvedValue(NextResponse.json({ error: "Lay out the fillings before paying." }, { status: 400 }));
      const res = await post("in_store");
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "Lay out the fillings before paying." });
      expect(h.reads).toBe(2);
    });

    it("a refusal after the save wrote the Result names it, so the configurator stops autosaving", async () => {
      h.later = [held];
      h.submit.mockResolvedValue(NextResponse.json({ error: "Failed to save the fillings" }, { status: 500 }));
      const res = await post("in_store");
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: "Failed to save the fillings", resultId: RESULT });
      expect(h.reads).toBe(2);
    });
  });
});
