import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";
import { sgtLocalToUtcMs } from "@/lib/appointments/slots";

const h = vi.hoisted(() => ({
  seats: [] as { startMs: number; endMs: number; party: number }[],
  bookCalendarSlot: vi.fn(async () => ({ eventId: "evt-1", contact: "created" })),
}));

const chain = (result: unknown) => {
  const c: Record<string, unknown> = {};
  for (const k of ["select", "eq", "gt", "lt", "neq"]) c[k] = () => c;
  c.in = async () => result;
  c.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return c;
};

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    rpc: async () => ({ data: false, error: null }),
    from: () => chain({ data: [], error: null }),
  }),
}));
vi.mock("@/lib/locations", () => ({
  getLocation: vi.fn(async () => ({ id: "loc-1", name: "Studio", address: "1 Road", bookable: true })),
}));
vi.mock("@/lib/appointments/calendar", () => ({
  listOccupancy: async () => ({ blocks: [], seats: h.seats, homeVisits: [] }),
  createEvent: vi.fn(),
}));
vi.mock("@/lib/appointments/settings-store", () => ({ getAppointmentSettings: vi.fn() }));
vi.mock("@/lib/appointments/book-slot", async (orig) => ({
  ...(await orig<typeof import("@/lib/appointments/book-slot")>()),
  bookCalendarSlot: h.bookCalendarSlot,
}));
vi.mock("@/lib/marketing-consent/consent", () => ({ recordBoxConsentByEmail: vi.fn() }));

const { POST } = await import("@/app/api/appointments/book/route");

const DAY = { y: 2027, m: 1, d: 6 };
const at = (hour: number) => new Date(sgtLocalToUtcMs(DAY.y, DAY.m, DAY.d, hour)).toISOString();

const post = (extra: Record<string, unknown>) =>
  POST(
    new Request("https://x.test/api/appointments/book", {
      method: "POST",
      body: JSON.stringify({
        location_id: "loc-1",
        start_iso: at(14),
        guest_name: "Jane",
        phone: "+6587805311",
        email: "jane@example.com",
        ...extra,
      }),
    }),
  );

beforeEach(() => {
  resetRateLimits();
  h.seats = [];
  h.bookCalendarSlot.mockClear();
});

describe("POST /api/appointments/book — party size", () => {
  it("refuses a party of 0 or 5, and a party size that isn't a whole number", async () => {
    expect((await post({ party_size: 0 })).status).toBe(400);
    expect((await post({ party_size: 5 })).status).toBe(400);
    expect((await post({ party_size: 2.5 })).status).toBe(400);
    expect(h.bookCalendarSlot).not.toHaveBeenCalled();
  });

  it("books party 3 as one event over two hours, stamped with the party, whatever end the client sent", async () => {
    const res = await post({ party_size: 3, end_iso: at(15) });
    expect(res.status).toBe(200);
    expect(h.bookCalendarSlot).toHaveBeenCalledWith(
      expect.objectContaining({ startIso: at(14), endIso: at(16), partySize: 3 }),
    );
    expect(await res.json()).toMatchObject({ startIso: at(14), endIso: at(16), partySize: 3 });
  });

  it("defaults to one person in one slot", async () => {
    expect((await post({})).status).toBe(200);
    expect(h.bookCalendarSlot).toHaveBeenCalledWith(expect.objectContaining({ endIso: at(15), partySize: 1 }));
  });

  it("409s party 3 when its second hour is already full", async () => {
    h.seats = [{ startMs: Date.parse(at(15)), endMs: Date.parse(at(16)), party: 2 }];
    expect((await post({ party_size: 3 })).status).toBe(409);
    expect(h.bookCalendarSlot).not.toHaveBeenCalled();
  });

  it("still books one person beside one already booked in the slot", async () => {
    h.seats = [{ startMs: Date.parse(at(14)), endMs: Date.parse(at(15)), party: 1 }];
    expect((await post({ party_size: 1 })).status).toBe(200);
    expect((await post({ party_size: 2 })).status).toBe(409);
  });

  it("400s party 3 at the last hour of the day, when its second hour falls outside opening hours", async () => {
    expect((await post({ party_size: 3, start_iso: at(18) })).status).toBe(400);
    expect((await post({ party_size: 1, start_iso: at(18) })).status).toBe(200);
  });
});
