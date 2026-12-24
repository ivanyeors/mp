import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPOINTMENT_SETTINGS } from "@/lib/appointments/settings";
import { sgtLocalToUtcMs } from "@/lib/appointments/slots";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  events: [] as Record<string, unknown>[],
  patches: [] as { id: string; url: string; body: Record<string, unknown> }[],
  deleted: [] as string[],
  listed: [] as string[],
  reminder: vi.fn(async () => ({})),
  contact: vi.fn(async () => "created"),
  confirm: vi.fn(),
  telegram: vi.fn(async () => "sent"),
  consent: vi.fn(),
  closeCheckout: vi.fn(async () => "closed"),
  retrieve: vi.fn(async (): Promise<unknown> => null),
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin: fake } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fake(h.db as never) };
});
vi.mock("@/lib/appointments/google-auth", () => ({ getGoogleAccessToken: async () => "t" }));
vi.mock("@/lib/appointments/settings-store", () => ({
  getAppointmentSettings: async () => ({ ...DEFAULT_APPOINTMENT_SETTINGS, homeVisitsEnabled: true, whatsappEnabled: true }),
}));
vi.mock("@/lib/appointments/contacts", () => ({ syncGuestContact: h.contact }));
vi.mock("@/lib/appointments/reminders-db", () => ({ upsertPendingReminder: h.reminder }));
vi.mock("@/lib/appointments/remind", () => ({ sendDayBeforeReminder: vi.fn(), sendMorningOfReminder: vi.fn() }));
vi.mock("@/lib/appointments/whatsapp", () => ({ sendTemplateMessage: h.confirm }));
vi.mock("@/lib/appointments/phone", async (orig) => ({
  ...(await orig<typeof import("@/lib/appointments/phone")>()),
  isPhoneAllowed: () => true,
}));
vi.mock("@/lib/telegram/notify", () => ({ sendTelegram: h.telegram }));
vi.mock("@/lib/marketing-consent/consent", () => ({ recordBoxConsent: h.consent }));
vi.mock("@/lib/stripe/client", () => ({ getStripe: () => ({}) }));
vi.mock("@/lib/stripe/close-checkout", async (orig) => ({
  ...(await orig<typeof import("@/lib/stripe/close-checkout")>()),
  closeOpenCheckout: h.closeCheckout,
  retrieveCheckout: h.retrieve,
}));

const {
  finalizeHomeVisitBooking,
  linkHomeVisitCustomer,
  loadPaidHomeVisit,
  notePaidHomeVisitCancelled,
  releaseHomeVisitHold,
  releaseUnpaidHomeVisit,
  sweepLapsedHomeVisitHolds,
} = await import("@/lib/appointments/home-visit-payment");

const at = (hour: number, minute = 0) => new Date(sgtLocalToUtcMs(2027, 1, 6, hour, minute)).toISOString();
const NOW = sgtLocalToUtcMs(2027, 1, 1, 9, 0);
const PAY_BY = new Date(NOW + 36 * 60_000).toISOString();
const ORDER = "orders-1";
const ADDRESS = "Blk 123 Example Street 4, #05-67, Singapore 560123";
const AWAITING =
  "Home visit fee: $40, not paid yet. Order #MP-1. This is a hold, not a booking. It clears itself if the fee isn't paid.";

const admin = () => fakeSupabaseAdmin(h.db as FakeDb) as never;
const order = () => h.db.orders.find((o) => o.id === ORDER)!;
const timeline = (type: string) => h.db.order_timeline.filter((t) => t.event_type === type);
const held = (extra: Row = {}, priv: Row = {}): Row => ({
  id: "ev-1",
  summary: "Awaiting payment: Ada Tan - Mpillow Customisation (Home visit)",
  location: ADDRESS,
  description: ["Name: Ada Tan", "Phone: +6591234567", "Email: ada@example.com", "Party size: 2 people", "", "Home visit", AWAITING].join("\n"),
  start: { dateTime: at(14) },
  end: { dateTime: at(17) },
  extendedProperties: {
    private: { mpVisit: "home", mpPartySize: "2", mpPay: "awaiting", mpPayBy: PAY_BY, mpOrder: ORDER, ...priv },
  },
  ...extra,
});
const eventId = (url: string) => decodeURIComponent(/\/events\/([^/?]+)/.exec(url)?.[1] ?? "");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW + 5 * 60_000));
  vi.clearAllMocks();
  h.closeCheckout.mockResolvedValue("closed");
  h.db = {
    orders: [
      {
        id: ORDER,
        order_number: "MP-1",
        email: "ada@example.com",
        phone: "+6591234567",
        status: "confirmed",
        paid_at: "2027-01-01T01:05:00.000Z",
        subtotal: 40,
        total: 40,
        currency: "SGD",
        amount_refunded: 0,
        stripe_session_id: "cs_test_1234567890",
      },
    ],
    order_timeline: [
      {
        id: "t-1",
        order_id: ORDER,
        event_type: "home_visit_hold",
        metadata: { calendar_event_id: "ev-1", starts_at: at(14), ends_at: at(17), party_size: 2 },
      },
    ],
  };
  h.events = [held()];
  h.patches = [];
  h.deleted = [];
  h.listed = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const id = eventId(url);
      if (method === "PATCH") {
        const body = JSON.parse(String(init!.body)) as Row;
        h.patches.push({ id, url, body });
        Object.assign(h.events.find((e) => e.id === id)!, body);
        return Response.json({ id });
      }
      if (method === "DELETE") {
        h.deleted.push(id);
        h.events = h.events.filter((e) => e.id !== id);
        return new Response(null, { status: 204 });
      }
      if (id) {
        const ev = h.events.find((e) => e.id === id);
        return ev ? Response.json(ev) : new Response("gone", { status: 404 });
      }
      h.listed.push(url);
      return Response.json({ items: h.events });
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("finalizeHomeVisitBooking", () => {
  it("turns the hold into the booking once the fee is paid: invite, paid note, reminder", async () => {
    expect(await finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).toBe("booked");

    const [patch] = h.patches;
    expect(patch!.url).toContain("sendUpdates=all");
    expect(patch!.body).toMatchObject({
      summary: "Ada Tan - Mpillow Customisation (Home visit)",
      attendees: [{ email: "ada@example.com", displayName: "Ada Tan" }],
      extendedProperties: {
        private: { mpVisit: "home", mpPartySize: "2", mpPay: "paid", mpOrder: ORDER },
      },
    });
    const description = String(patch!.body.description);
    expect(description).toContain("Home visit fee: $40, paid online. Order #MP-1");
    expect(description).not.toContain("not paid yet");
    expect(description).toContain("Phone: +6591234567");

    expect(h.reminder).toHaveBeenCalledWith({
      calendarEventId: "ev-1",
      phone: "+6591234567",
      guestName: "Ada Tan",
      appointmentType: "customisation",
      startsAt: at(14),
    });
    expect(h.contact).toHaveBeenCalledWith({ name: "Ada Tan", phone: "+6591234567", email: "ada@example.com" });
    expect(timeline("home_visit_booked")).toMatchObject([{ order_id: ORDER, metadata: { calendar_event_id: "ev-1" } }]);
    expect(order().needs_attention ?? false).toBe(false);
    expect(JSON.stringify(h.db)).not.toContain("Example Street");
  });

  it("does it once: Stripe sending the event again changes nothing and messages nobody", async () => {
    await finalizeHomeVisitBooking(admin(), ORDER, "ev-1");
    expect(await finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).toBe("already_done");
    expect(h.patches).toHaveLength(1);
    expect(h.reminder).toHaveBeenCalledTimes(1);
    expect(timeline("home_visit_booked")).toHaveLength(1);
  });

  it("finishes the reminder and the order note when an earlier try stopped after the calendar was updated", async () => {
    h.reminder.mockRejectedValueOnce(new Error("db down"));
    await expect(finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).rejects.toThrow("db down");
    expect(timeline("home_visit_booked")).toEqual([]);
    expect(await finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).toBe("booked");
    expect(h.patches).toHaveLength(1);
    expect(h.reminder).toHaveBeenCalledTimes(2);
    expect(timeline("home_visit_booked")).toHaveLength(1);
  });

  it("still books a payment that lands after the hold ran out, when the day is free", async () => {
    vi.setSystemTime(new Date(NOW + 50 * 60_000));
    expect(await finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).toBe("booked");
    expect(order().needs_attention ?? false).toBe(false);
  });

  it("books it and tells Staff when the day was given away after the hold ran out", async () => {
    vi.setSystemTime(new Date(NOW + 50 * 60_000));
    h.events.push({
      id: "ev-2",
      summary: "Bo - Mpillow Customisation (Home visit)",
      start: { dateTime: at(10) },
      end: { dateTime: at(13) },
      extendedProperties: { private: { mpVisit: "home" } },
    });
    expect(await finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).toBe("booked_over_limit");
    expect(h.patches[0]!.body).toMatchObject({ extendedProperties: { private: { mpPay: "paid" } } });
    expect(order().needs_attention).toBe(true);
    expect(timeline("home_visit_over_limit")).toHaveLength(1);
    expect(h.telegram).toHaveBeenCalledWith(expect.stringContaining("Order #MP-1"));
    expect(JSON.stringify(h.telegram.mock.calls)).not.toContain("Example Street");
  });

  it("still tells Staff of two visits on one day when confirming failed part-way the first time", async () => {
    vi.setSystemTime(new Date(NOW + 50 * 60_000));
    h.events.push({
      id: "ev-2",
      summary: "Bo - Mpillow Customisation (Home visit)",
      start: { dateTime: at(10) },
      end: { dateTime: at(13) },
      extendedProperties: { private: { mpVisit: "home" } },
    });
    h.reminder.mockRejectedValueOnce(new Error("db down"));
    await expect(finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).rejects.toThrow("db down");
    expect(order().needs_attention ?? false).toBe(false);

    expect(await finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).toBe("booked_over_limit");
    expect(order().needs_attention).toBe(true);
    expect(timeline("home_visit_over_limit")).toHaveLength(1);
    expect(h.patches).toHaveLength(1);
  });

  it("tells Staff when two customers were paying for the same day at once and this one paid", async () => {
    h.events.push({ ...held({}, { mpOrder: "orders-2" }), id: "ev-2", start: { dateTime: at(10) }, end: { dateTime: at(13) } });
    expect(await finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).toBe("booked_over_limit");
    expect(order().needs_attention).toBe(true);
  });

  it("flags two visits on one day before it records the booking, so a failed flag is tried again, and flags it once", async () => {
    vi.setSystemTime(new Date(NOW + 50 * 60_000));
    h.events.push({
      id: "ev-2",
      summary: "Bo - Mpillow Customisation (Home visit)",
      start: { dateTime: at(10) },
      end: { dateTime: at(13) },
      extendedProperties: { private: { mpVisit: "home" } },
    });
    expect(await finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).toBe("booked_over_limit");
    expect(timeline("home_visit_over_limit")).toHaveLength(1);
    const types = h.db.order_timeline.map((t) => t.event_type);
    expect(types.indexOf("home_visit_over_limit")).toBeLessThan(types.indexOf("home_visit_booked"));

    expect(await finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).toBe("already_done");
    expect(timeline("home_visit_over_limit")).toHaveLength(1);
  });

  it("tells Staff once when the fee was paid but the hold is gone, and books nothing", async () => {
    h.events = [];
    expect(await finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).toBe("hold_gone");
    expect(await finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).toBe("hold_gone");
    expect(order().needs_attention).toBe(true);
    expect(timeline("home_visit_hold_gone")).toHaveLength(1);
    expect(h.telegram).toHaveBeenCalledTimes(1);
    expect(h.patches).toEqual([]);
    expect(h.reminder).not.toHaveBeenCalled();
  });

  it("never confirms a hold that belongs to another order", async () => {
    h.events = [held({}, { mpOrder: "orders-9" })];
    expect(await finalizeHomeVisitBooking(admin(), ORDER, "ev-1")).toBe("hold_gone");
    expect(h.patches).toEqual([]);
  });
});

describe("releasing a hold", () => {
  it("removes an unpaid hold, live or run out, and never a paid booking or another event", async () => {
    expect(await releaseHomeVisitHold("ev-1")).toBe("released");
    expect(h.deleted).toEqual(["ev-1"]);
    expect(await releaseHomeVisitHold("ev-1")).toBe("gone");

    h.events = [held({}, { mpPay: "paid" }), { ...held({}, { mpPay: undefined }), id: "ev-2" }];
    expect(await releaseHomeVisitHold("ev-1")).toBe("not_a_hold");
    expect(await releaseHomeVisitHold("ev-2")).toBe("not_a_hold");
    expect(h.deleted).toEqual(["ev-1"]);
  });

  it("cancels the unpaid order and frees the time when the customer goes back from the payment page", async () => {
    Object.assign(order(), { status: "pending", paid_at: null });
    expect(await releaseUnpaidHomeVisit(admin(), ORDER)).toBe("released");
    expect(h.closeCheckout).toHaveBeenCalledWith("cs_test_1234567890");
    expect(order()).toMatchObject({ status: "cancelled" });
    expect(h.deleted).toEqual(["ev-1"]);
    expect(timeline("checkout_released")).toHaveLength(1);
  });

  it("leaves a paid order and its booking alone, also when the payment went through a moment ago", async () => {
    expect(await releaseUnpaidHomeVisit(admin(), ORDER)).toBe("paid");
    Object.assign(order(), { status: "pending", paid_at: null });
    h.closeCheckout.mockResolvedValue("complete");
    expect(await releaseUnpaidHomeVisit(admin(), ORDER)).toBe("paid");
    expect(order().status).toBe("pending");
    expect(h.deleted).toEqual([]);
  });

  it("does nothing for an order that is no home visit", async () => {
    h.db.order_timeline = [];
    Object.assign(order(), { status: "pending", paid_at: null });
    expect(await releaseUnpaidHomeVisit(admin(), ORDER)).toBe("nothing");
    expect(order().status).toBe("pending");
    expect(h.closeCheckout).not.toHaveBeenCalled();
  });

  it("sweeps away holds that ran out over an hour ago, and only those", async () => {
    h.events = [
      held(),
      { ...held({}, { mpPayBy: new Date(NOW - 30 * 60_000).toISOString() }), id: "ev-recent" },
      { ...held({}, { mpPayBy: new Date(NOW - 90 * 60_000).toISOString() }), id: "ev-old" },
    ];
    expect(await sweepLapsedHomeVisitHolds()).toBe(1);
    expect(h.deleted).toEqual(["ev-old"]);
    expect(h.listed[0]).toContain("privateExtendedProperty=mpPay%3Dawaiting");
    const until = Date.parse(new URL(h.listed[0]!).searchParams.get("timeMax")!);
    expect(until - Date.now()).toBeGreaterThan(366 * 86_400_000);
  });
});

describe("a paid home visit that is cancelled", () => {
  beforeEach(() => {
    h.db.order_timeline.push({
      id: "t-2",
      order_id: ORDER,
      event_type: "home_visit_booked",
      metadata: { calendar_event_id: "ev-1" },
    });
  });

  it("notes on the order who cancelled and that the fee is not refunded, without asking Staff to decide", async () => {
    expect(await notePaidHomeVisitCancelled(admin(), "ev-1", "customer", at(14))).toBe(true);
    expect(order().needs_attention ?? false).toBe(false);
    const notes = timeline("home_visit_cancelled");
    expect(String(notes[0]!.message)).toMatch(
      /cancelled by the customer\. The Home visit fee of SGD 40\.00 is not refunded\./,
    );
    expect(notes[0]).toMatchObject({ metadata: { calendar_event_id: "ev-1", cancelled_by: "customer" } });
    expect(h.telegram).not.toHaveBeenCalled();

    expect(await notePaidHomeVisitCancelled(admin(), "ev-1", "staff", at(14))).toBe(true);
    expect(timeline("home_visit_cancelled")).toHaveLength(1);
  });

  it("says nothing for a visit with no fee order, or one already refunded", async () => {
    expect(await notePaidHomeVisitCancelled(admin(), "ev-other", "staff", at(14))).toBe(false);
    Object.assign(order(), { status: "refunded" });
    expect(await notePaidHomeVisitCancelled(admin(), "ev-1", "staff", at(14))).toBe(false);
    Object.assign(order(), { status: "confirmed", amount_refunded: 40 });
    expect(await notePaidHomeVisitCancelled(admin(), "ev-1", "staff", at(14))).toBe(false);
    expect(h.telegram).not.toHaveBeenCalled();
  });
});

describe("the customer record of a paid home visit", () => {
  beforeEach(() => {
    h.db.customers = [];
    Object.assign(order(), { customer_id: null, shipping_address: { recipient: "Ada Tan", line1: "Home visit" } });
  });

  it("makes the customer from the booking's name, email and mobile, and puts the order under it", async () => {
    const id = await linkHomeVisitCustomer(admin(), ORDER, false);
    expect(h.db.customers).toMatchObject([{ id, email: "ada@example.com", first_name: "Ada Tan", phone: "+6591234567" }]);
    expect(order().customer_id).toBe(id);
    expect(h.consent).not.toHaveBeenCalled();
  });

  it("uses the record the customer already has, fills in a missing mobile, and keeps their name", async () => {
    h.db.customers = [{ id: "cust-1", email: "ada@example.com", first_name: "Ada", phone: null }];
    expect(await linkHomeVisitCustomer(admin(), ORDER, true)).toBe("cust-1");
    expect(h.db.customers).toMatchObject([{ id: "cust-1", first_name: "Ada", phone: "+6591234567" }]);
    expect(order().customer_id).toBe("cust-1");
    expect(h.consent).toHaveBeenCalledWith(expect.anything(), "cust-1", true, "appointment");
  });

  it("leaves an order that already has its customer alone", async () => {
    Object.assign(order(), { customer_id: "cust-7" });
    expect(await linkHomeVisitCustomer(admin(), ORDER, true)).toBe("cust-7");
    expect(h.db.customers).toEqual([]);
    expect(h.consent).not.toHaveBeenCalled();
  });

  it("answers with nothing, and does not throw, when there is no such order", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await linkHomeVisitCustomer(admin(), "orders-none", false)).toBeNull();
    quiet.mockRestore();
  });
});

describe("the page the customer lands on after paying", () => {
  const view = (session = "cs_test_1234567890") => loadPaidHomeVisit(admin(), session);

  it("waits while the payment or the booking is still being confirmed", async () => {
    expect(await view()).toEqual({ kind: "confirming" });
    Object.assign(order(), { status: "pending", paid_at: null });
    expect(await view()).toEqual({ kind: "confirming" });
  });

  it("says it wasn't paid, and frees the time, when a payment that left for a bank's page came back failed", async () => {
    Object.assign(order(), { status: "pending", paid_at: null });
    h.retrieve.mockResolvedValue({ status: "open", payment_intent: { status: "requires_payment_method" } });
    expect(await view()).toEqual({ kind: "unpaid" });
    expect(order().status).toBe("cancelled");
    expect(h.deleted).toEqual(["ev-1"]);
  });

  it("keeps waiting, and keeps the time, while such a payment may still go through or cannot be read", async () => {
    Object.assign(order(), { status: "pending", paid_at: null });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const session of [
      { status: "open", payment_intent: { status: "processing" } },
      { status: "open", payment_intent: { status: "requires_action" } },
      { status: "open", payment_intent: null },
      { status: "complete", payment_intent: { status: "succeeded" } },
    ]) {
      h.retrieve.mockResolvedValue(session);
      expect(await view()).toEqual({ kind: "confirming" });
    }
    h.retrieve.mockRejectedValue(new Error("Stripe is down"));
    expect(await view()).toEqual({ kind: "confirming" });
    expect(order().status).toBe("pending");
    expect(h.deleted).toEqual([]);
    quiet.mockRestore();
  });

  it("shows the booking once it is confirmed", async () => {
    await finalizeHomeVisitBooking(admin(), ORDER, "ev-1");
    expect(await view()).toEqual({
      kind: "booked",
      eventId: "ev-1",
      startsAt: at(14),
      endsAt: at(17),
      address: ADDRESS,
      partySize: 2,
      fee: 40,
      email: "ada@example.com",
      orderNumber: "MP-1",
    });
  });

  it("says it wasn't paid when the order was cancelled, and asks to be contacted when the hold is gone", async () => {
    Object.assign(order(), { status: "cancelled", paid_at: null });
    expect(await view()).toEqual({ kind: "unpaid" });
    Object.assign(order(), { status: "confirmed", paid_at: "2027-01-01T01:05:00.000Z" });
    h.events = [];
    expect(await view()).toEqual({ kind: "contact", orderNumber: "MP-1" });
  });

  it("finds nothing for a made-up or missing session, or an order that is no home visit", async () => {
    expect(await view("cs_nope_1234567890")).toEqual({ kind: "not_found" });
    expect(await loadPaidHomeVisit(admin(), undefined)).toEqual({ kind: "not_found" });
    expect(await view("1; drop")).toEqual({ kind: "not_found" });
    h.db.order_timeline = [];
    expect(await view()).toEqual({ kind: "not_found" });
  });
});
