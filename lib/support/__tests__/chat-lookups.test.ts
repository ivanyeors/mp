import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => fakeSupabaseAdmin({}) }));

const {
  LOOKUP_NAMES,
  LOOKUP_PROOF_MAX_AGE_MS,
  LOOKUP_TOOLS,
  NEEDS_TEAM_STATUS,
  chatLookups,
  chatOrderStatus,
  lookupsAllowed,
  orderCheckNeeded,
  orderNumbersIn,
  noOrdersRuleApplies,
  chatReturnStatus,
  readMyAppointments,
  readMyOrders,
  readMyPoints,
  readMyReturns,
} = await import("@/lib/support/chat-lookups");
const { aiTrackingLinks } = await import("@/lib/support/ai-reply-links");

type Row = Record<string, unknown>;

const A = "aaaaaaaa-0000-4000-8000-00000000000a";
const B = "bbbbbbbb-0000-4000-8000-00000000000b";
const T0 = new Date("2026-12-17T06:05:00Z");

const MARKERS = {
  shipping_address: { line1: "MARK-shipping_address" },
  billing_address: { line1: "MARK-billing_address" },
  phone: "MARK-phone",
  email: "mark-email@marker.test",
  notes: "MARK-notes",
  internal_notes: "MARK-internal_notes",
  payment_reference: "MARK-payment_reference",
  payment_method: "MARK-payment_method",
  stripe_session_id: "MARK-stripe_session_id",
  coupon_code: "MARK-coupon_code",
  total: 987654.32,
  subtotal: 876543.21,
  amount_refunded: 765432.1,
};

function order(id: string, customerId: string, number: string, status: string, extra: Row = {}): Row {
  return {
    ...MARKERS,
    id,
    customer_id: customerId,
    order_number: number,
    status,
    created_at: "2026-12-01T03:00:00Z",
    shipping_courier: "Ninja Van",
    tracking_url: `https://track.example/${number}`,
    tracking_number: "MARK-tracking_number",
    shipped_at: "2026-12-03T03:00:00Z",
    delivered_at: null,
    ...extra,
  };
}

const item = (orderId: string, title: string, extra: Row = {}): Row => ({
  id: `item-${orderId}-${title}`,
  order_id: orderId,
  product_title: title,
  variant_title: "Size M",
  quantity: 1,
  sku: "MARK-sku",
  unit_price: 456789.01,
  total_price: 456789.01,
  image_url: "https://img.example/MARK-image",
  ...extra,
});

function seeded(): FakeDb {
  return {
    customers: [
      { id: A, email: "ann@example.com", phone: "MARK-phone", notes: "MARK-notes", first_name: "Ann" },
      { id: B, email: "bob@example.com", phone: "MARK-phone", notes: "MARK-notes", first_name: "Bob" },
    ],
    orders: [order("oa1", A, "MP-20261201-0001", "shipped"), order("ob1", B, "MP-20261201-0002", "shipped")],
    order_items: [item("oa1", "Mpillow Premium"), item("ob1", "Mbolster")],
    rma_requests: [
      {
        id: "a1b2c3d4-0000-4000-8000-0000000000r1",
        order_id: "oa1",
        customer_id: A,
        resolution: "exchange",
        status: "instructions_sent",
        reason: "MARK-reason",
        customer_note: "MARK-customer_note",
        admin_note: "MARK-admin_note",
        photo_urls: ["https://img.example/MARK-photo_urls"],
        tracking_number: "MARK-rma-tracking",
        created_at: "2026-12-05T03:00:00Z",
        updated_at: "2026-12-06T03:00:00Z",
      },
      {
        id: "b1b2c3d4-0000-4000-8000-0000000000r2",
        order_id: "ob1",
        customer_id: B,
        resolution: "repair",
        status: "requested",
        created_at: "2026-12-05T03:00:00Z",
        updated_at: "2026-12-06T03:00:00Z",
      },
    ],
    site_settings: [],
  };
}

const asDb = (db: FakeDb, extra: Row = {}) => ({ ...fakeSupabaseAdmin(db), ...extra }) as unknown as SupabaseClient;

const hasNoMarker = (out: unknown) => {
  const s = JSON.stringify(out);
  expect(s).not.toMatch(/MARK|marker\.test|987654|876543|765432|456789/);
};

describe("chatOrderStatus: a whitelist, not a pass-through", () => {
  it.each([
    ["confirmed", "Confirmed"],
    ["processing", "Processing"],
    ["shipped", "Shipped"],
    ["delivered", "Delivered"],
  ])("%s keeps its label", (status, label) => {
    expect(chatOrderStatus(status)).toEqual({ status: label, needsTeam: false });
  });

  it.each(["refunded", "partially_refunded", "disputed", "payment_failed", "pending", "cancelled", "brand_new_status", ""])(
    "%j is for the team, with the fixed label",
    (status) => {
      expect(chatOrderStatus(status)).toEqual({ status: NEEDS_TEAM_STATUS, needsTeam: true });
      expect(NEEDS_TEAM_STATUS).toBe("The team needs to check this order");
    },
  );

  it("a disputed order reaches the model with neither the word nor its tracking", async () => {
    const db = seeded();
    db.orders = [order("oa1", A, "MP-20261201-0001", "disputed")];
    const out = await readMyOrders(asDb(db), A);
    const s = JSON.stringify(out);
    expect(s).not.toMatch(/disputed/i);
    expect(s).not.toContain("https://");
    expect(out.orders[0]).toEqual({
      orderNumber: "MP-20261201-0001",
      status: NEEDS_TEAM_STATUS,
      needsTeam: true,
      placedOn: "2026-12-01",
      items: [{ name: "Mpillow Premium (Size M)", quantity: 1 }],
    });
  });
});

describe("the readers return only whitelisted fields, and only the given customer's", () => {
  it("my_orders", async () => {
    const out = await readMyOrders(asDb(seeded()), A);
    hasNoMarker(out);
    expect(out).toEqual({
      orders: [
        {
          orderNumber: "MP-20261201-0001",
          status: "Shipped",
          needsTeam: false,
          placedOn: "2026-12-01",
          items: [{ name: "Mpillow Premium (Size M)", quantity: 1 }],
          courier: "Ninja Van",
          trackingUrl: "https://track.example/MP-20261201-0001",
          shippedOn: "2026-12-03",
          deliveredOn: null,
        },
      ],
      mayBeIncomplete: true,
    });
    expect(JSON.stringify(out)).not.toContain("MP-20261201-0002");
  });

  it("my_orders gives no tracking link that is not a plain https address", async () => {
    const db = seeded();
    db.orders = [
      order("oa1", A, "MP-20261201-0001", "shipped", { tracking_url: "http://track.example/1" }),
      order("oa2", A, "MP-20261201-0003", "shipped", { tracking_url: "https://user:pw@track.example/1" }),
      order("oa3", A, "MP-20261201-0004", "shipped", { tracking_url: "javascript:alert(1)" }),
      order("oa4", A, "MP-20261201-0005", "shipped", { tracking_url: "https://track.example/a b" }),
    ];
    const out = await readMyOrders(asDb(db), A);
    expect(out.orders.map((o) => o.trackingUrl)).toEqual([null, null, null, null]);
  });

  it("my_returns", async () => {
    const out = await readMyReturns(asDb(seeded()), A);
    hasNoMarker(out);
    expect(out).toEqual({
      returns: [
        {
          reference: "a1b2c3d4",
          orderNumber: "MP-20261201-0001",
          resolution: "Exchange",
          status: "Instructions sent",
          needsTeam: false,
          requestedOn: "2026-12-05",
          updatedOn: "2026-12-06",
        },
      ],
    });
  });

  it("my_appointments, keyed by the customer's own email, with calendarUnavailable passed through", async () => {
    const seen: unknown[] = [];
    const out = await readMyAppointments(asDb(seeded()), A, {
      bookings: async (owner) => {
        seen.push(owner);
        return {
          bookings: [
            {
              eventId: "MARK-eventId",
              kind: "readjustment",
              title: "Re-adjustment",
              detail: "MARK-detail",
              startsAt: "2026-12-20T02:00:00.000Z",
              endsAt: "2026-12-20T03:00:00.000Z",
              locationId: "MARK-locationId",
              locationName: "Mpillow Bukit Timah",
              partySize: 1,
              changeable: true,
              feeDueAtVisit: 456789.01,
            },
          ],
          calendarUnavailable: true,
        };
      },
    });
    expect(seen).toEqual([{ customerId: A, email: "ann@example.com" }]);
    hasNoMarker(out);
    expect(out).toEqual({
      appointments: [{ kind: "Re-adjustment", startsAt: "2026-12-20T02:00:00.000Z", locationName: "Mpillow Bukit Timah" }],
      calendarUnavailable: true,
    });
  });

  it("my_appointments names a home visit without its address", async () => {
    const home = {
      eventId: "MARK-eventId",
      title: "Customisation",
      startsAt: "2026-12-20T02:00:00.000Z",
      locationName: "MARK-address",
      homeAddress: "MARK-address",
      visit: "home" as const,
    };
    const out = await readMyAppointments(asDb(seeded()), A, {
      bookings: async () => ({ bookings: [home], calendarUnavailable: false, homeAddresses: { "MARK-eventId": "MARK-address" } }),
    });
    hasNoMarker(out);
    expect(out.appointments).toEqual([
      { kind: "Customisation (home visit)", startsAt: "2026-12-20T02:00:00.000Z", locationName: "Home visit" },
    ]);
  });

  it("my_appointments treats a throw or a slow calendar as calendarUnavailable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const thrown = await readMyAppointments(asDb(seeded()), A, {
      bookings: async () => {
        throw new Error("google down");
      },
    });
    expect(thrown).toEqual({ appointments: [], calendarUnavailable: true });
    const slow = await readMyAppointments(asDb(seeded()), A, { bookings: () => new Promise(() => {}), timeoutMs: 5 });
    expect(slow).toEqual({ appointments: [], calendarUnavailable: true });
    vi.restoreAllMocks();
  });

  it("my_points", async () => {
    const calls: Row[] = [];
    const db = asDb(seeded(), {
      rpc: async (fn: string, args: Row) => {
        calls.push({ fn, ...args });
        return { data: [{ available: 120, pending: 30, lifetime: 456789.01, note: "MARK-notes" }], error: null };
      },
    });
    const out = await readMyPoints(db, A);
    hasNoMarker(out);
    expect(out).toEqual({ available: 120, pending: 30 });
    expect(calls).toEqual([{ fn: "points_balance", p_customer_id: A }]);
  });
});

describe("recent proof of the email", () => {
  const at = (msAgo: number) => new Date(T0.getTime() - msAgo).toISOString();
  it.each([
    [{ customer_id: A, email_proven_at: at(23 * 3600_000) }, true],
    [{ customer_id: A, email_proven_at: at(LOOKUP_PROOF_MAX_AGE_MS) }, true],
    [{ customer_id: A, email_proven_at: at(25 * 3600_000) }, false],
    [{ customer_id: A, email_proven_at: null }, false],
    [{ customer_id: null, email_proven_at: at(60_000) }, false],
    [{ customer_id: A, email_proven_at: at(-60_000) }, false],
  ])("%j → %s", (chat, ok) => {
    expect(lookupsAllowed(chat, T0)).toBe(ok);
  });
});

describe("the tools", () => {
  it("take no input, strictly", () => {
    for (const tool of Object.values(LOOKUP_TOOLS)) {
      expect(tool).toMatchObject({ strict: true, input_schema: { type: "object", properties: {}, additionalProperties: false } });
    }
  });

  it("refuse any input without reading, and with no input read only the bound customer", async () => {
    const db = seeded();
    const reads: string[] = [];
    const base = fakeSupabaseAdmin(db);
    const spy = { from: (t: string) => (reads.push(t), base.from(t)) } as unknown as SupabaseClient;
    const lookups = await chatLookups({ customer_id: A, email_proven_at: T0.toISOString() }, { now: T0, names: LOOKUP_NAMES, db: spy });
    reads.length = 0;
    for (const input of [{ customer_id: B }, { order_number: "MP-20261201-0002" }, { email: "bob@example.com" }, null, "B", []]) {
      const r = await lookups.run({ id: "t1", name: "my_orders", input });
      expect(r.toolResult).toMatchObject({ is_error: true, tool_use_id: "t1" });
    }
    expect(reads).toEqual([]);
    expect(lookups.trace.results).toEqual([]);
    const ok = await lookups.run({ id: "t2", name: "my_orders", input: {} });
    expect(ok.toolResult.is_error).toBeUndefined();
    expect(String(ok.toolResult.content)).toContain("MP-20261201-0001");
    expect(String(ok.toolResult.content)).not.toContain("MP-20261201-0002");
    expect(reads).toContain("orders");
  });

  it("offer nothing without recent proof, and my_points only while points are live", async () => {
    const db = seeded();
    const none = await chatLookups({ customer_id: A, email_proven_at: null }, { now: T0, names: LOOKUP_NAMES, db: asDb(db) });
    expect(none.tools).toEqual([]);
    const off = await chatLookups({ customer_id: A, email_proven_at: T0.toISOString() }, { now: T0, names: LOOKUP_NAMES, db: asDb(db) });
    expect(off.offered).toEqual(["my_orders", "my_appointments", "my_returns"]);
    db.site_settings = [
      { key: "points_enabled", value: "true" },
      { key: "points_launch_at", value: "2026-01-01T00:00:00Z" },
    ];
    const live = await chatLookups({ customer_id: A, email_proven_at: T0.toISOString() }, { now: T0, names: LOOKUP_NAMES, db: asDb(db) });
    expect(live.offered).toEqual(["my_orders", "my_appointments", "my_returns", "my_points"]);
  });
});

describe("orderCheckNeeded", () => {
  const result = (...orders: { orderNumber: string; needsTeam: boolean }[]) => ({
    orders: orders.map((o) => ({ ...o, status: "x", placedOn: null, items: [] })),
    mayBeIncomplete: true as const,
  });
  const trace = (patch: Partial<{ orders: ReturnType<typeof result>[]; failed: ("my_orders" | "my_returns")[] }> = {}) => ({
    orders: [],
    returns: [],
    failed: [],
    ...patch,
  });
  it("is nothing when no lookup ran", () => expect(orderCheckNeeded(trace())).toBeNull());
  it("is no_orders for an empty result", () => expect(orderCheckNeeded(trace({ orders: [result()] }))).toBe("no_orders"));
  it("is lookup_failed when an order or Return lookup threw", () => {
    expect(orderCheckNeeded(trace({ failed: ["my_orders"] }))).toBe("lookup_failed");
    expect(orderCheckNeeded(trace({ failed: ["my_returns"] }))).toBe("lookup_failed");
    expect(orderCheckNeeded({ orders: [], returns: [], failed: ["my_points"] })).toBeNull();
  });
  it("is needs_team when any order, or a named order, needs the team", () => {
    expect(
      orderCheckNeeded(trace({ orders: [result({ orderNumber: "MP-20261201-0001", needsTeam: false }, { orderNumber: "MP-20261201-0003", needsTeam: true })] })),
    ).toBe("needs_team");
    expect(orderCheckNeeded(trace(), { missing: [], needsTeam: true })).toBe("needs_team");
  });
});

describe("tracking links an AI reply may show", () => {
  it("are only https links worded Track your parcel", () => {
    expect(
      aiTrackingLinks(
        "[Track your parcel](https://track.example/1) [track your parcel](https://track.example/2) [Free pillow](https://evil.example) [Track your parcel](http://track.example/3) [Track your parcel](/account/orders)",
      ),
    ).toEqual(["https://track.example/1", "https://track.example/2"]);
  });
});

describe("F3b: order numbers as people type them", () => {
  it.each([
    ["MP-20260101-0001", ["MP-20260101-0001"]],
    ["mp 20260101 0001", ["MP-20260101-0001"]],
    ["mp202601010001", ["MP-20260101-0001"]],
    ["#MP-20260101-0001.", ["MP-20260101-0001"]],
    ["MP – 20260101 – 12345", ["MP-20260101-12345"]],
    ["order #0001", []],
    ["call 20260101 0001", []],
    ["MP-1042", []],
  ])("%j → %j", (text, numbers) => expect(orderNumbersIn(text)).toEqual(numbers));
});

describe("F4: Return status is a whitelist", () => {
  it.each([
    ["requested", "exchange", "Requested"],
    ["approved", "replacement", "Approved"],
    ["instructions_sent", "exchange", "Instructions sent"],
    ["received", "replacement", "Received"],
  ])("%s %s keeps its label", (status, resolution, label) => {
    expect(chatReturnStatus(status, resolution)).toMatchObject({ status: label, needsTeam: false });
  });

  it.each([
    ["refunded", "exchange"],
    ["rejected", "exchange"],
    ["cancelled", "replacement"],
    ["completed", "exchange"],
    ["brand_new_status", "exchange"],
    ["requested", "refund"],
    ["received", "refund"],
    ["requested", "store_credit"],
  ])("%s %s is for the team", (status, resolution) => {
    expect(chatReturnStatus(status, resolution)).toEqual({ status: "The team needs to check this Return", needsTeam: true });
  });

  it("my_returns shows neither the money status nor the refund resolution", async () => {
    const db = seeded();
    db.rma_requests[0] = { ...db.rma_requests[0], resolution: "refund", status: "refunded" };
    const out = await readMyReturns(asDb(db), A);
    expect(JSON.stringify(out)).not.toMatch(/refund/i);
    expect(out.returns[0]).toEqual({
      reference: "a1b2c3d4",
      orderNumber: "MP-20261201-0001",
      status: "The team needs to check this Return",
      needsTeam: true,
      requestedOn: "2026-12-05",
    });
  });
});

describe("F6: a Return is shown only when its order is the customer's too", () => {
  it("drops an RMA of A's whose order belongs to B", async () => {
    const db = seeded();
    db.rma_requests[0] = { ...db.rma_requests[0], order_id: "ob1" };
    const out = await readMyReturns(asDb(db), A);
    expect(out.returns).toEqual([]);
  });
});

describe("round 4: when the no_orders rule runs", () => {
  const base = { proven: true, trace: { called: [] as string[] } };
  it("runs only for a chat with a fresh proof and my_orders not called this turn", () => {
    expect(noOrdersRuleApplies(base)).toBe(true);
    expect(noOrdersRuleApplies({ proven: false, trace: { called: [] } })).toBe(false);
    expect(noOrdersRuleApplies({ ...base, trace: { called: ["my_orders"] } })).toBe(false);
    expect(noOrdersRuleApplies({ ...base, trace: { called: ["my_returns"] } })).toBe(true);
  });

  it("counts a my_orders call that ran as called, and one refused for its input as not", async () => {
    const db = seeded();
    const lookups = await chatLookups({ customer_id: A, email_proven_at: T0.toISOString() }, { now: T0, names: LOOKUP_NAMES, db: asDb(db) });
    await lookups.run({ id: "t1", name: "my_orders", input: { customer_id: B } });
    expect(noOrdersRuleApplies(lookups)).toBe(true);
    await lookups.run({ id: "t2", name: "my_orders", input: {} });
    expect(noOrdersRuleApplies(lookups)).toBe(false);
  });
});
