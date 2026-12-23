import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/appointments/google-auth", () => ({ getGoogleAccessToken: vi.fn(async () => "t") }));

const h = vi.hoisted(() => ({ events: [] as unknown[] }));
vi.mock("@/lib/appointments/calendar", () => ({ listGuestBookings: async () => h.events }));

const { mergeMyBookings, listMyBookings } = await import("@/lib/appointments/my-bookings");
const { DEFAULT_APPOINTMENT_SETTINGS } = await import("@/lib/appointments/settings");

const settings = {
  ...DEFAULT_APPOINTMENT_SETTINGS,
  customisationSummaryMatch: "Customisation",
  readjustmentSummaryMatch: "Re-adjustment",
};

const NOW = new Date("2026-11-24T03:00:00.000Z");
const names = new Map([["loc-1", "Mpillow Studio"], ["loc-2", "Partner Store"]]);

const event = (extra: Record<string, unknown> = {}) => ({
  id: "ev-c",
  summary: "Ada Tan - Customisation",
  startsAt: "2026-11-28T02:00:00.000Z",
  endsAt: "2026-11-28T03:00:00.000Z",
  state: "live" as const,
  guestEmail: "ada@example.com",
  location: "1 Studio Rd",
  locationId: "loc-1",
  readjustmentBookingId: null as string | null,
  partySize: 1,
  visit: "studio" as const,
  privateProps: {},
  ...extra,
});

const row = (extra: Record<string, unknown> = {}) => ({
  id: "bk-1",
  calendar_event_id: "ev-r",
  start_at: "2026-11-25T02:00:00.000Z",
  end_at: "2026-11-25T03:00:00.000Z",
  location_id: "loc-1",
  location_name: "Mpillow Studio",
  product_label: "Premium Mpillow · Size M",
  complimentary: true,
  fee_amount: 0,
  fee_order_id: null as string | null,
  ...extra,
});

describe("mergeMyBookings", () => {
  it("shows the fee due in person only for a re-adjustment with a fee and nothing paid online", () => {
    const merge = (r: Record<string, unknown>) =>
      mergeMyBookings({ readjustments: [row(r)], events: [], locationNames: names, settings, now: NOW })[0].feeDueAtVisit;
    expect(merge({ complimentary: false, fee_amount: "30.00" })).toBe(30);
    expect(merge({})).toBeNull();
    expect(merge({ complimentary: false, fee_amount: 30, fee_order_id: "ord-1" })).toBeNull();
    expect(merge({ complimentary: false, fee_amount: 0 })).toBeNull();
    const custom = mergeMyBookings({ readjustments: [], events: [event()], locationNames: names, settings, now: NOW });
    expect(custom[0].feeDueAtVisit).toBeNull();
  });

  it("lists re-adjustments and customisation visits, soonest first, with who can still change them", () => {
    const out = mergeMyBookings({
      readjustments: [row({ start_at: "2026-11-24T08:00:00.000Z", end_at: "2026-11-24T09:00:00.000Z" })],
      events: [event()],
      locationNames: names,
      settings,
      now: NOW,
    });
    expect(out.map((b) => [b.eventId, b.kind, b.changeable])).toEqual([
      ["ev-r", "readjustment", false],
      ["ev-c", "customisation", true],
    ]);
    expect(out[0].detail).toBe("Premium Mpillow · Size M");
    expect(out[1].locationName).toBe("Mpillow Studio");
    expect(out.map((b) => b.partySize)).toEqual([1, 1]);
  });

  it("shows a re-adjustment at its live calendar time and place, listed once", () => {
    const moved = event({
      id: "ev-r",
      summary: "Ada Tan - Re-adjustment",
      readjustmentBookingId: "bk-1",
      startsAt: "2026-11-30T02:00:00.000Z",
      endsAt: "2026-11-30T03:00:00.000Z",
      locationId: "loc-2",
    });
    const out = mergeMyBookings({ readjustments: [row()], events: [moved], locationNames: names, settings, now: NOW });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ startsAt: "2026-11-30T02:00:00.000Z", locationName: "Partner Store" });
  });

  it("hides a re-adjustment whose invite was declined, but keeps one the email search didn't find", () => {
    const declined = event({ id: "ev-r", readjustmentBookingId: "bk-1", state: "declined" });
    expect(mergeMyBookings({ readjustments: [row()], events: [declined], locationNames: names, settings, now: NOW })).toEqual(
      [],
    );
    expect(mergeMyBookings({ readjustments: [row()], events: [], locationNames: names, settings, now: NOW })).toHaveLength(1);
  });

  it("drops past visits, declined customisation visits, and other appointment types", () => {
    const out = mergeMyBookings({
      readjustments: [],
      events: [
        event({ id: "past", startsAt: "2026-11-20T02:00:00.000Z" }),
        event({ id: "declined", state: "declined" }),
        event({ id: "readj-no-row", summary: "Ada Tan - Re-adjustment", readjustmentBookingId: "bk-9" }),
      ],
      locationNames: names,
      settings,
      now: NOW,
    });
    expect(out).toEqual([]);
  });

  it("carries the order line a re-adjustment is for, and none for a customisation visit or a pillow not listed", () => {
    const out = mergeMyBookings({
      readjustments: [row({ order_item_id: "item-1" }), row({ id: "bk-2", calendar_event_id: "ev-u", order_item_id: null })],
      events: [event()],
      locationNames: names,
      settings,
      now: NOW,
    });
    expect(out.map((b) => [b.eventId, b.orderItemId])).toEqual([
      ["ev-r", "item-1"],
      ["ev-u", null],
      ["ev-c", null],
    ]);
  });

  it("still lists re-adjustments when Google can't be reached", () => {
    const out = mergeMyBookings({ readjustments: [row()], events: null, locationNames: names, settings, now: NOW });
    expect(out.map((b) => b.eventId)).toEqual(["ev-r"]);
  });

  it("never lists an event that isn't a customisation visit, such as a meeting the customer was invited to", () => {
    const out = mergeMyBookings({
      readjustments: [],
      events: [event({ id: "meeting", summary: "Supplier meeting" })],
      locationNames: names,
      settings,
      now: NOW,
    });
    expect(out).toEqual([]);
  });
});

describe("listMyBookings", () => {
  it("finds a re-adjustment Staff moved later in Google, after its stored time has passed", async () => {
    const stale = row({ id: "bk-7", calendar_event_id: "ev-r", start_at: "2026-11-23T02:00:00.000Z", end_at: "2026-11-23T03:00:00.000Z" });
    h.events = [
      event({
        id: "ev-r",
        summary: "Ada Tan - Re-adjustment",
        readjustmentBookingId: "bk-7",
        startsAt: "2026-12-02T02:00:00.000Z",
        endsAt: "2026-12-02T03:00:00.000Z",
      }),
    ];
    const queries: string[] = [];
    const admin = {
      from: () => {
        let byId = false;
        const b = {
          select: () => b,
          eq: () => b,
          not: () => b,
          gt: () => b,
          in: (_col: string, ids: string[]) => ((byId = true), queries.push(ids.join(",")), b),
          then: (resolve: (v: unknown) => unknown) =>
            Promise.resolve({ data: byId ? [stale] : [], error: null }).then(resolve),
        };
        return b;
      },
    } as never;
    const { bookings } = await listMyBookings(
      { customerId: "cust-1", email: "ada@example.com" },
      { settings, locationNames: names, now: NOW, admin },
    );
    expect(queries).toEqual(["bk-7"]);
    expect(bookings).toHaveLength(1);
    expect(bookings[0]).toMatchObject({ kind: "readjustment", startsAt: "2026-12-02T02:00:00.000Z", changeable: true });
  });
});

describe("mergeMyBookings party size", () => {
  it("carries a customisation party's size and true end time from its calendar event", () => {
    const out = mergeMyBookings({
      readjustments: [],
      events: [event({ partySize: 3, endsAt: "2026-11-28T04:00:00.000Z" })],
      locationNames: names,
      settings,
      now: NOW,
    });
    expect(out.map((b) => [b.partySize, b.endsAt])).toEqual([[3, "2026-11-28T04:00:00.000Z"]]);
  });
});

describe("listMyBookings: a home visit's address", () => {
  it("comes beside the bookings, never inside one, and only for home visits", async () => {
    const visit = event({ id: "ev-h", visit: "home", locationId: null, location: "8 Example Lane" });
    h.events = [visit, event()];
    const query: Record<string, unknown> = {};
    for (const k of ["select", "eq", "not"]) query[k] = () => query;
    query.gt = async () => ({ data: [], error: null });
    const admin = { from: () => query } as never;
    const out = await listMyBookings({ customerId: "c", email: "ada@example.com" }, { settings, locationNames: names, now: NOW, admin });
    expect(out.homeAddresses).toEqual({ "ev-h": "8 Example Lane" });
    expect(out.bookings.find((b) => b.eventId === "ev-h")).toMatchObject({ visit: "home", locationName: "Home visit" });
    expect(JSON.stringify(out.bookings)).not.toContain("Example Lane");
  });
});
