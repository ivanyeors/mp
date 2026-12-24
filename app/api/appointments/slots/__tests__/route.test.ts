import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/appointments/slots/route";
import { sgtLocalToUtcMs } from "@/lib/appointments/slots";

type Interval = { startMs: number; endMs: number };

const h = vi.hoisted(() => ({
  freeBusy: vi.fn<(fromIso: string, toIso: string, settings?: unknown, opts?: unknown) => Promise<Interval[]>>(),
  seats: [] as (Interval & { party: number })[],
  homeVisits: [] as Interval[],
  stored: [] as { key: string; value: string }[],
  owned: null as { event: { id: string; partySize: number; visit?: string; startsAt?: string; endsAt?: string } } | null,
  user: null as { email: string } | null,
}));

vi.mock("@/lib/appointments/book-slot", () => ({
  loadOccupancy: async (fromIso: string, toIso: string, settings: unknown, opts: unknown) => ({
    blocks: await h.freeBusy(fromIso, toIso, settings, opts),
    seats: h.seats,
    homeVisits: h.homeVisits,
  }),
}));
vi.mock("@/lib/appointments/reschedule", async (original) => ({
  ...(await original<typeof import("@/lib/appointments/reschedule")>()),
  findOwnedBooking: async () => h.owned,
}));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => h.user }));
vi.mock("@/lib/auth/customer-identity", () => ({
  linkCustomerToAuthUser: async () => ({ id: "cust-1", email: "ada@example.com" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: () => ({ select: () => ({ in: async () => ({ data: h.stored, error: null }) }) }),
  }),
}));

function get(query: string): Promise<Response> {
  return GET(new Request(`http://test/api/appointments/slots?${query}`));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(sgtLocalToUtcMs(2026, 11, 24, 9, 0)));
  h.freeBusy.mockReset();
  h.seats = [];
  h.homeVisits = [];
  h.stored = [];
  h.owned = null;
  h.user = null;
  h.freeBusy.mockResolvedValue([
    { startMs: sgtLocalToUtcMs(2026, 11, 25, 0, 0), endMs: sgtLocalToUtcMs(2026, 11, 26, 0, 0) },
  ]);
});
afterEach(() => vi.useRealTimers());

describe("GET /api/appointments/slots?month=", () => {
  it("returns the month's days that still have a free time, leaving out a fully booked day", async () => {
    const res = await get("month=2026-11");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.days.map((d: { date: string }) => d.date)).toEqual([
      "2026-11-24",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
    ]);
  });

  it("asks the calendar about the whole month, Singapore time", async () => {
    await get("month=2026-11");
    expect(h.freeBusy).toHaveBeenCalledWith(
      "2026-10-31T16:00:00.000Z",
      "2026-11-30T16:00:00.000Z",
      expect.any(Object),
      { excludeEventId: undefined },
    );
  });

  it("refuses a month that does not exist", async () => {
    expect((await get("month=2026-13")).status).toBe(400);
    expect((await get("month=2026-1")).status).toBe(400);
    expect(h.freeBusy).not.toHaveBeenCalled();
  });

  it("502s when the calendar can't be read, so the picker leaves every day open", async () => {
    h.freeBusy.mockRejectedValue(new Error("Google down"));
    expect((await get("month=2026-11")).status).toBe(502);
  });
});

describe("GET /api/appointments/slots?date=", () => {
  it("still lists one day's times", async () => {
    const body = await (await get("date=2026-11-26")).json();
    expect(body.slots).toHaveLength(9);
    expect(body.suggestions).toEqual([]);
  });

  it("suggests next month's earliest days when this month is full", async () => {
    h.freeBusy.mockResolvedValue([
      { startMs: sgtLocalToUtcMs(2026, 11, 24, 0, 0), endMs: sgtLocalToUtcMs(2026, 12, 1, 0, 0) },
    ]);
    const body = await (await get("date=2026-11-26")).json();
    expect(body.slots).toEqual([]);
    expect(body.suggestions.map((d: { date: string }) => d.date)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
    expect(h.freeBusy).toHaveBeenLastCalledWith(
      "2026-11-23T16:00:00.000Z",
      "2026-12-31T16:00:00.000Z",
      expect.any(Object),
      { excludeEventId: undefined },
    );
  });
});

describe("GET /api/appointments/slots — party", () => {
  const at = (hour: number) => sgtLocalToUtcMs(2026, 11, 26, hour);

  it("lists a party of 3's start times as two-hour spans", async () => {
    const body = await (await get("date=2026-11-26&party=3")).json();
    expect(body.slots).toHaveLength(8);
    expect(Date.parse(body.slots[0].endIso) - Date.parse(body.slots[0].startIso)).toBe(2 * 60 * 60_000);
  });

  it("leaves a day out of the month for a party that no longer fits", async () => {
    h.seats = [{ startMs: at(0), endMs: at(24), party: 1 }];
    const open = async (party: number) =>
      (await (await get(`month=2026-11&party=${party}`)).json()).days.map((d: { date: string }) => d.date);
    expect(await open(1)).toContain("2026-11-26");
    expect(await open(2)).not.toContain("2026-11-26");
  });

  it("refuses a party outside 1 to 4", async () => {
    expect((await get("date=2026-11-26&party=0")).status).toBe(400);
    expect((await get("date=2026-11-26&party=5")).status).toBe(400);
    expect((await get("date=2026-11-26&party=two")).status).toBe(400);
  });

  it("for a change, uses the booking's own party and leaves its seats out, only for its owner", async () => {
    expect((await get("date=2026-11-26&exclude=ev-1")).status).toBe(404);
    h.user = { email: "ada@example.com" };
    h.owned = { event: { id: "ev-1", partySize: 3 } };
    const body = await (await get("date=2026-11-26&exclude=ev-1")).json();
    expect(Date.parse(body.slots[0].endIso) - Date.parse(body.slots[0].startIso)).toBe(2 * 60 * 60_000);
    expect(h.freeBusy).toHaveBeenLastCalledWith(expect.any(String), expect.any(String), expect.any(Object), {
      excludeEventId: "ev-1",
    });
  });
});

describe("GET /api/appointments/slots — visit=home", () => {
  const ON = [
    { key: "appointments_home_visits_enabled", value: "true" },
    { key: "appointments_home_visit_lead_days", value: "2" },
  ];
  const minutes = (s: { startIso: string; endIso: string }) => (Date.parse(s.endIso) - Date.parse(s.startIso)) / 60_000;

  const ownVisit = {
    event: { id: "ev-1", partySize: 3, visit: "home", startsAt: "2026-11-28T02:00:00Z", endsAt: "2026-11-28T04:30:00Z" },
  };

  it("lists home visit times by party, and none without visit=home changes", async () => {
    h.stored = ON;
    const home = await (await get("date=2026-11-27&visit=home&party=2")).json();
    expect(home.slots.map(minutes)).toEqual(Array(7).fill(180));
    const studio = await (await get("date=2026-11-27&party=2")).json();
    expect(studio.slots.map(minutes)).toEqual(Array(9).fill(60));
  });

  it("keeps the notice days out of the day list, the month and the suggestions", async () => {
    h.stored = ON;
    h.freeBusy.mockResolvedValue([]);
    const day = await (await get("date=2026-11-25&visit=home")).json();
    expect(day.slots).toEqual([]);
    expect(day.suggestions[0].date).toBe("2026-11-26");
    const month = await (await get("month=2026-11&visit=home")).json();
    expect(month.days.map((d: { date: string }) => d.date)).toEqual(["2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"]);
  });

  it("offers nothing while home visits are off, and never asks the calendar", async () => {
    expect(await (await get("date=2026-11-27&visit=home")).json()).toEqual({ ok: true, slots: [], suggestions: [] });
    expect(await (await get("month=2026-11&visit=home")).json()).toEqual({ ok: true, days: [] });
    expect(h.freeBusy).not.toHaveBeenCalled();
  });

  it("for a change, uses the owned visit's party and leaves the visit itself out", async () => {
    h.stored = ON;
    h.user = { email: "ada@example.com" };
    h.owned = ownVisit;
    const body = await (await get("date=2026-11-27&visit=home&exclude=ev-1")).json();
    expect(minutes(body.slots[0])).toBe(150);
    expect(h.freeBusy).toHaveBeenLastCalledWith(expect.any(String), expect.any(String), expect.any(Object), {
      excludeEventId: "ev-1",
    });
  });

  it("still lists times to move the customer's own home visit while the service is off", async () => {
    h.stored = [{ key: "appointments_home_visit_lead_days", value: "2" }];
    h.user = { email: "ada@example.com" };
    h.owned = ownVisit;
    h.freeBusy.mockResolvedValue([]);
    const day = await (await get("date=2026-11-27&visit=home&party=1&exclude=ev-1")).json();
    expect(day.slots.map(minutes)).toEqual(Array(7).fill(150));
    const month = await (await get("month=2026-11&visit=home&exclude=ev-1")).json();
    expect(month.days[0].date).toBe("2026-11-26");
    const tooSoon = await (await get("date=2026-11-25&visit=home&exclude=ev-1")).json();
    expect(tooSoon.slots).toEqual([]);
    expect(tooSoon.suggestions[0].date).toBe("2026-11-26");
  });

  it("leaves the visit's own time out of the times to move it to", async () => {
    h.stored = ON;
    h.user = { email: "ada@example.com" };
    h.owned = ownVisit;
    h.freeBusy.mockResolvedValue([]);
    const body = await (await get("date=2026-11-28&visit=home&exclude=ev-1")).json();
    expect(body.slots.map((s: { startIso: string }) => s.startIso)).not.toContain("2026-11-28T02:00:00.000Z");
  });

  it("gives nothing for the caller's own home visit once it can no longer be changed", async () => {
    h.user = { email: "ada@example.com" };
    h.owned = { event: { ...ownVisit.event, startsAt: "2026-11-24T06:00:00Z", endsAt: "2026-11-24T08:30:00Z" } };
    expect((await get("date=2026-11-27&visit=home&exclude=ev-1")).status).toBe(404);
  });

  it("while the service is off, gives nothing for a visit that is not the caller's, or not a home visit", async () => {
    expect((await get("date=2026-11-27&visit=home&exclude=ev-1")).status).toBe(404);
    h.user = { email: "ada@example.com" };
    expect((await get("date=2026-11-27&visit=home&exclude=ev-1")).status).toBe(404);
    h.owned = { event: { ...ownVisit.event, visit: "studio" } };
    expect((await get("date=2026-11-27&visit=home&exclude=ev-1")).status).toBe(400);
  });

  it("refuses a visit it does not know", async () => {
    expect((await get("date=2026-11-27&visit=office")).status).toBe(400);
  });
});
