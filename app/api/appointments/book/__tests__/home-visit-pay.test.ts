import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sgtLocalToUtcMs } from "@/lib/appointments/slots";
import { resetRateLimits } from "@/lib/rate-limit";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  feeUnread: false,
  events: [] as Record<string, unknown>[],
  googleDown: false,
  rival: null as Record<string, unknown> | null,
  create: vi.fn(),
  expire: vi.fn(async () => ({})),
  reminder: vi.fn(async () => ({})),
  contact: vi.fn(async () => "created"),
  consent: vi.fn(),
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const fake = fakeSupabaseAdmin(h.db as FakeDb);
      return {
        rpc: async () => ({ data: false, error: null }),
        from: (table: string) => {
          if (table === "service_prices" && h.feeUnread) {
            const q: Row = {};
            for (const k of ["select", "eq"]) q[k] = () => q;
            q.maybeSingle = async () => ({ data: null, error: { message: "down" } });
            return q as never;
          }
          return fake.from(table);
        },
      };
    },
  };
});
vi.mock("@/lib/stripe/client", () => ({
  getStripe: () => ({ checkout: { sessions: { create: h.create, expire: h.expire } } }),
}));
vi.mock("@/lib/appointments/google-auth", () => ({ getGoogleAccessToken: async () => "t" }));
vi.mock("@/lib/appointments/settings-store", () => ({ getAppointmentSettings: vi.fn() }));
vi.mock("@/lib/appointments/contacts", () => ({ syncGuestContact: h.contact }));
vi.mock("@/lib/appointments/reminders-db", () => ({ upsertPendingReminder: h.reminder }));
vi.mock("@/lib/appointments/remind", () => ({ sendDayBeforeReminder: vi.fn(), sendMorningOfReminder: vi.fn() }));
vi.mock("@/lib/appointments/whatsapp", () => ({ sendTemplateMessage: vi.fn() }));
vi.mock("@/lib/marketing-consent/consent", () => ({ recordBoxConsentByEmail: h.consent, recordBoxConsent: vi.fn() }));
vi.mock("@/lib/telegram/notify", () => ({ sendTelegram: vi.fn(async () => "sent") }));

const { POST } = await import("@/app/api/appointments/book/route");

const at = (hour: number, minute = 0) => new Date(sgtLocalToUtcMs(2027, 1, 6, hour, minute)).toISOString();
const NOW = sgtLocalToUtcMs(2027, 1, 1, 9, 0);
const home_address = { postalCode: "560123", street: "Blk 123 Example Street 4", unit: "#05-67", accessNotes: "Lift lobby B" };

const post = (extra: Row = {}) =>
  POST(
    new Request("https://x.test/api/appointments/book", {
      method: "POST",
      body: JSON.stringify({
        visit: "home",
        home_address,
        start_iso: at(14),
        guest_name: "Ada Tan",
        phone: "+6591234567",
        email: "Ada@Example.com",
        locale: "zh-CN",
        ...extra,
      }),
    }),
  );

const PUBLISHABLE = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;

const eventId = (url: string) => decodeURIComponent(/\/events\/([^/?]+)/.exec(url)?.[1] ?? "");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  resetRateLimits();
  h.db = {
    site_settings: [
      { key: "appointments_home_visits_enabled", value: "true" },
      { key: "appointments_home_visit_lead_days", value: "2" },
    ],
    service_prices: [{ key: "home_visit", msrp: "40.00", cost_price: "12.00", currency: "SGD" }],
    customers: [],
    orders: [],
    order_items: [],
    order_timeline: [],
    tax_rates: [],
  };
  h.feeUnread = false;
  h.events = [];
  h.googleDown = false;
  h.rival = null;
  h.create.mockReset();
  h.create.mockImplementation(async () => ({ id: "cs_test_1234567890", url: "https://pay.test/c/1" }));
  h.expire.mockClear();
  h.reminder.mockClear();
  h.contact.mockClear();
  h.consent.mockClear();
  delete process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "POST") {
        if (h.googleDown) return new Response("down", { status: 500 });
        const created = { id: `ev-${h.events.length + 1}`, ...(JSON.parse(String(init!.body)) as Row) };
        h.events.push(created);
        if (h.rival) h.events.push(h.rival);
        return Response.json({ id: created.id });
      }
      if (method === "DELETE") {
        h.events = h.events.filter((e) => e.id !== eventId(url));
        return new Response(null, { status: 204 });
      }
      return Response.json({ items: h.events });
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  if (PUBLISHABLE === undefined) delete process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  else process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = PUBLISHABLE;
});

describe("POST /api/appointments/book — a home visit with a fee", () => {
  it("pays on our page: 15 minutes on the clock, the hold two minutes longer, and a client secret back", async () => {
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = "pk_test_abc";
    h.create.mockImplementation(async () => ({ id: "cs_test_1234567890", client_secret: "cs_test_1234567890_secret_abc" }));
    const res = await post({ payment_ui: "elements", marketing_email: true });
    const [order] = h.db.orders;
    expect(await res.json()).toEqual({
      ok: true,
      pay: { clientSecret: "cs_test_1234567890_secret_abc", orderId: order!.id, paySeconds: 900 },
      startIso: at(14),
      endIso: at(17),
      partySize: 1,
    });
    expect(h.events[0]).toMatchObject({
      extendedProperties: { private: { mpPay: "awaiting", mpPayBy: new Date(NOW + 17 * 60_000).toISOString() } },
    });
    const [params] = h.create.mock.calls[0]!;
    expect(params).toMatchObject({
      ui_mode: "elements",
      return_url: "https://www.mpillow.com/zh-sg/appointments/home-visit/confirmed?session_id={CHECKOUT_SESSION_ID}",
      metadata: { order_id: order!.id, purpose: "home_visit", marketing_email: "1" },
      expires_at: Math.floor((NOW + 31 * 60_000) / 1000),
    });
    expect(params).not.toHaveProperty("success_url");
    expect(params).not.toHaveProperty("cancel_url");
    expect(h.db.order_timeline).toMatchObject([
      { event_type: "home_visit_hold", metadata: { hold_until: new Date(NOW + 17 * 60_000).toISOString() } },
    ]);

    const bo = { email: "bo@example.com", phone: "+6598765432", start_iso: at(10), payment_ui: "elements" };
    vi.setSystemTime(new Date(NOW + 16 * 60_000));
    expect((await post(bo)).status).toBe(409);
    vi.setSystemTime(new Date(NOW + 18 * 60_000));
    expect((await post(bo)).status).toBe(200);
  });

  it("uses Stripe's own page when ours can't take the payment, whatever the page asked for", async () => {
    const res = await post({ payment_ui: "elements" });
    expect(await res.json()).toMatchObject({ ok: true, checkoutUrl: "https://pay.test/c/1" });
    expect(h.create.mock.calls[0]![0]).not.toHaveProperty("ui_mode");
  });

  it("makes no customer record, and records no marketing tick, before the fee is paid", async () => {
    await post({ marketing_email: true });
    expect(h.db.customers).toEqual([]);
    expect(h.db.orders[0]!.customer_id ?? null).toBeNull();
    expect(h.consent).not.toHaveBeenCalled();
    expect(h.create.mock.calls[0]![0]).toMatchObject({ metadata: { marketing_email: "1" } });
  });

  it("holds the time, makes an unpaid order and sends the customer to pay", async () => {
    const res = await post({ party_size: 2 });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, checkoutUrl: "https://pay.test/c/1", startIso: at(14), endIso: at(17), partySize: 2 });

    const [order] = h.db.orders;
    expect(order).toMatchObject({
      email: "ada@example.com",
      phone: "+6591234567",
      status: "pending",
      subtotal: 40,
      total: 40,
      tax_amount: 0,
      payment_method: "stripe",
      locale: "zh-CN",
      stripe_session_id: "cs_test_1234567890",
      shipping_address: { recipient: "Ada Tan", line1: "Home visit", country: "SG" },
    });
    expect(order!.paid_at ?? null).toBeNull();
    expect(h.db.customers).toEqual([]);
    expect(h.db.order_items).toMatchObject([
      {
        order_id: order!.id,
        kind: "service",
        service_key: "home_visit",
        sku: "SERVICE-HOME-VISIT",
        product_title: "Home visit fee",
        quantity: 1,
        unit_price: 40,
        total_price: 40,
        unit_cost: 12,
      },
    ]);

    const [hold] = h.events;
    expect(hold).toMatchObject({
      summary: "Awaiting payment: Ada Tan - Mpillow Customisation (Home visit)",
      location: "Blk 123 Example Street 4, #05-67, Singapore 560123",
      start: { dateTime: at(14) },
      end: { dateTime: at(17) },
      extendedProperties: {
        private: {
          mpVisit: "home",
          mpPartySize: "2",
          mpPay: "awaiting",
          mpPayBy: new Date(NOW + 33 * 60_000).toISOString(),
          mpOrder: order!.id,
        },
      },
    });
    expect(hold).not.toHaveProperty("attendees");
    expect(String(hold!.description)).toContain("Home visit fee: $40, not paid yet.");
    expect(h.reminder).not.toHaveBeenCalled();
    expect(h.contact).not.toHaveBeenCalled();

    const [params] = h.create.mock.calls[0]!;
    expect(params).toMatchObject({
      mode: "payment",
      customer_email: "ada@example.com",
      line_items: [{ quantity: 1, price_data: { currency: "sgd", unit_amount: 4000, product_data: { name: "Home visit fee" } } }],
      metadata: { order_id: order!.id, purpose: "home_visit", calendar_event_id: "ev-1" },
      payment_intent_data: { metadata: { order_id: order!.id, purpose: "home_visit" } },
      success_url: "https://www.mpillow.com/zh-sg/appointments/home-visit/confirmed?session_id={CHECKOUT_SESSION_ID}",
      cancel_url: `https://www.mpillow.com/api/appointments/home-visit/release?order=${order!.id}&lang=zh-CN`,
      expires_at: Math.floor((NOW + 31 * 60_000) / 1000),
    });

    expect(h.db.order_timeline).toMatchObject([
      { order_id: order!.id, event_type: "home_visit_hold", metadata: { calendar_event_id: "ev-1", party_size: 2 } },
    ]);
    for (const kept of [h.db, h.create.mock.calls, body]) {
      expect(JSON.stringify(kept)).not.toMatch(/Example Street|05-67|560123|Lift lobby/);
    }
  });

  it("keeps the day for the customer who is paying, and gives it back once the hold runs out", async () => {
    expect((await post()).status).toBe(200);
    expect((await post({ email: "bo@example.com", phone: "+6598765432", start_iso: at(10) })).status).toBe(409);
    expect(h.db.orders).toHaveLength(1);

    vi.setSystemTime(new Date(NOW + 34 * 60_000));
    expect((await post({ email: "bo@example.com", phone: "+6598765432", start_iso: at(10) })).status).toBe(200);
  });

  it("backs out when someone else took the day in the same moment", async () => {
    h.rival = {
      id: "ev-rival",
      summary: "Bo - Mpillow Customisation (Home visit)",
      start: { dateTime: at(10) },
      end: { dateTime: at(13) },
      extendedProperties: { private: { mpVisit: "home" } },
    };
    expect((await post()).status).toBe(409);
    expect(h.db.orders).toEqual([]);
    expect(h.events.map((e) => e.id)).toEqual(["ev-rival"]);
    expect(h.create).not.toHaveBeenCalled();
  });

  it("leaves no order and no hold behind when the payment page can't be opened", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    h.create.mockRejectedValue(new Error("stripe is down"));
    expect((await post()).status).toBe(502);
    expect(h.db.orders).toEqual([]);
    expect(h.events).toEqual([]);

    h.create.mockReset();
    h.googleDown = true;
    expect((await post({ email: "bo@example.com", phone: "+6598765432" })).status).toBe(502);
    expect(h.db.orders).toEqual([]);
    expect(h.create).not.toHaveBeenCalled();
    quiet.mockRestore();
  });

  it("refuses to book while the fee can't be read, so nobody books a paid visit for free", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    h.feeUnread = true;
    const res = await post();
    expect([res.status, (await res.json()).code]).toEqual([503, "fee_unread"]);
    expect(h.events).toEqual([]);
    expect(h.db.orders).toEqual([]);
    quiet.mockRestore();
  });

  it("books straight away, with no order, while the fee is $0", async () => {
    h.db.service_prices = [{ key: "home_visit", msrp: "0.00", cost_price: null, currency: "SGD" }];
    const res = await post();
    expect(await res.json()).toMatchObject({ ok: true, eventId: "ev-1" });
    expect(h.events[0]).toMatchObject({
      summary: "Ada Tan - Mpillow Customisation (Home visit)",
      attendees: [{ email: "Ada@Example.com" }],
      extendedProperties: { private: { mpVisit: "home", mpPartySize: "1" } },
    });
    expect(h.db.orders).toEqual([]);
    expect(h.create).not.toHaveBeenCalled();
    expect(h.reminder).toHaveBeenCalled();
  });
});
