import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/appointments/google-auth", () => ({ getGoogleAccessToken: vi.fn(async () => "t") }));

const { occupancyFromEvents } = await import("@/lib/appointments/calendar");
const { DEFAULT_APPOINTMENT_SETTINGS } = await import("@/lib/appointments/settings");
const {
  buildEventInsertBody,
  isOfferableSlot,
  listDaySlots,
  monthOpenDays,
  partySeatsPerSlot,
  partySizeOf,
  sgtLocalToUtcMs,
} = await import("@/lib/appointments/slots");

type Occupancy = import("@/lib/appointments/slots").Occupancy;

const P2 = { ...DEFAULT_APPOINTMENT_SETTINGS, slotCapacity: 2 };
const P1 = { ...DEFAULT_APPOINTMENT_SETTINGS, slotCapacity: 1 };
const WED = { y: 2026, m: 12, d: 9 };
const NOW = new Date(sgtLocalToUtcMs(2026, 12, 1, 9, 0));
const at = (hour: number) => sgtLocalToUtcMs(WED.y, WED.m, WED.d, hour);
const iso = (hour: number) => new Date(at(hour)).toISOString();
const hours = (slots: { startIso: string }[]) =>
  slots.map((s) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Singapore", hour: "2-digit", hour12: false }).format(new Date(s.startIso))));
const seat = (from: number, to: number, party = 1) => ({ startMs: at(from), endMs: at(to), party });
const occ = (o: Partial<Occupancy>): Occupancy => ({ blocks: [], seats: [], homeVisits: [], ...o });

describe("partySeatsPerSlot", () => {
  it("fills each slot up to capacity before using the next one", () => {
    expect(partySeatsPerSlot(1, 2)).toEqual([1]);
    expect(partySeatsPerSlot(2, 2)).toEqual([2]);
    expect(partySeatsPerSlot(3, 2)).toEqual([2, 1]);
    expect(partySeatsPerSlot(4, 2)).toEqual([2, 2]);
    expect(partySeatsPerSlot(3, 1)).toEqual([1, 1, 1]);
    expect(partySeatsPerSlot(4, 4)).toEqual([4]);
  });
});

describe("listDaySlots by party size (2 people per slot)", () => {
  it("offers party 3 as two back-to-back hours, ending inside the window", () => {
    const slots = listDaySlots([], P2, WED, NOW, 3);
    expect(hours(slots)).toEqual([10, 11, 12, 13, 14, 15, 16, 17]);
    expect(slots[0]).toMatchObject({ startIso: iso(10), endIso: iso(12) });
    expect(hours(listDaySlots([], P2, WED, NOW, 1))).toContain(18);
  });

  it("keeps a 1-or-2 person party to one slot", () => {
    expect(listDaySlots([], P2, WED, NOW, 2)[0]).toMatchObject({ startIso: iso(10), endIso: iso(11) });
  });

  it("still offers party 1 in a slot with one seat used, but not party 2", () => {
    const taken = occ({ seats: [seat(10, 11)] });
    expect(hours(listDaySlots(taken, P2, WED, NOW, 1))).toContain(10);
    expect(hours(listDaySlots(taken, P2, WED, NOW, 2))).not.toContain(10);
  });

  it("refuses party 3 when its second slot is full", () => {
    const taken = occ({ seats: [seat(11, 12, 2)] });
    expect(hours(listDaySlots(taken, P2, WED, NOW, 3))).not.toContain(10);
    expect(hours(listDaySlots(taken, P2, WED, NOW, 1))).toContain(10);
  });

  it("seats party 3 as [2, 1]: one seat used in its second hour fits, in its first hour does not", () => {
    expect(hours(listDaySlots(occ({ seats: [seat(11, 12)] }), P2, WED, NOW, 3))).toContain(10);
    expect(hours(listDaySlots(occ({ seats: [seat(10, 11)] }), P2, WED, NOW, 3))).not.toContain(10);
  });

  it("does not run party 3 across a gap between windows, nor past the last slot", () => {
    const availability = DEFAULT_APPOINTMENT_SETTINGS.availability.map((day, dow) =>
      dow === 3 ? [{ start: "10:00", end: "12:00" }, { start: "13:00", end: "17:00" }] : day,
    );
    expect(hours(listDaySlots([], { ...P2, availability }, WED, NOW, 3))).toEqual([10, 13, 14, 15]);
  });

  it("counts a booked party's seats hour by hour: party 3 at 10:00 fills 10:00 and leaves one seat at 11:00", () => {
    const taken = occ({ seats: [seat(10, 12, 3)] });
    const solo = hours(listDaySlots(taken, P2, WED, NOW, 1));
    expect(solo).not.toContain(10);
    expect(solo).toContain(11);
    expect(hours(listDaySlots(taken, P2, WED, NOW, 2))).not.toContain(11);
  });

  it("does not offer a start time that has passed", () => {
    const midday = new Date(at(12) - 60_000);
    expect(hours(listDaySlots([], P2, WED, midday, 3))[0]).toBe(12);
  });

  it("a block takes the whole slot, whatever the seats", () => {
    const taken = occ({ blocks: [{ startMs: at(11), endMs: at(12) }] });
    expect(hours(listDaySlots(taken, P2, WED, NOW, 1))).not.toContain(11);
    expect(hours(listDaySlots(taken, P2, WED, NOW, 3))).not.toContain(10);
  });
});

describe("one person per slot reproduces one booking per slot", () => {
  it("an appointment fills its slot just as a busy block does", () => {
    const asSeat = listDaySlots(occ({ seats: [seat(10, 11)] }), P1, WED, NOW, 1);
    const asBusy = listDaySlots([{ startMs: at(10), endMs: at(11) }], P1, WED, NOW, 1);
    expect(asSeat).toEqual(asBusy);
    expect(hours(asSeat)).not.toContain(10);
  });

  it("a party of 2 takes two whole slots", () => {
    expect(listDaySlots([], P1, WED, NOW, 2)[0]).toMatchObject({ startIso: iso(10), endIso: iso(12) });
  });
});

describe("isOfferableSlot by party size", () => {
  it("accepts only the party's full span", () => {
    expect(isOfferableSlot(iso(10), iso(12), P2, NOW, 3)).toBe(true);
    expect(isOfferableSlot(iso(10), iso(11), P2, NOW, 3)).toBe(false);
    expect(isOfferableSlot(iso(18), iso(20), P2, NOW, 3)).toBe(false);
    expect(isOfferableSlot(iso(18), iso(19), P2, NOW, 1)).toBe(true);
  });
});

describe("monthOpenDays by party size", () => {
  it("closes a day for party 2 when every slot has one seat used, but keeps it open for party 1", () => {
    const taken = occ({ seats: [seat(0, 24)] });
    const open = (party: number) => monthOpenDays(taken, P2, { y: 2026, m: 12 }, NOW, party).map((d) => d.date);
    expect(open(1)).toContain("2026-12-09");
    expect(open(2)).not.toContain("2026-12-09");
  });
});

describe("occupancyFromEvents", () => {
  const ev = (extra: Record<string, unknown>) => ({
    id: "e",
    summary: "Ada Tan - Mpillow Customisation",
    start: { dateTime: iso(10) },
    end: { dateTime: iso(11) },
    ...extra,
  });

  it("counts our appointment events as seats, stamped party or 1, and everything else as a block", () => {
    const out = occupancyFromEvents(
      [
        ev({ id: "a", extendedProperties: { private: { mpPartySize: "3" } }, end: { dateTime: iso(12) } }),
        ev({ id: "b" }),
        ev({ id: "c", summary: "Bo Lim - Mpillow Re-adjustment" }),
        ev({ id: "d", summary: "Staff lunch" }),
      ],
      P2,
    );
    expect(out.seats).toEqual([
      { startMs: at(10), endMs: at(12), party: 3 },
      { startMs: at(10), endMs: at(11), party: 1 },
      { startMs: at(10), endMs: at(11), party: 1 },
    ]);
    expect(out.blocks).toEqual([{ startMs: at(10), endMs: at(11) }]);
  });

  it("a non-appointment busy event blocks the slot for everyone", () => {
    const taken = occupancyFromEvents([ev({ summary: "Dentist" })], P2);
    expect(hours(listDaySlots(taken, P2, WED, NOW, 1))).not.toContain(10);
  });

  it("an unstamped appointment takes one seat", () => {
    const taken = occupancyFromEvents([ev({})], P2);
    expect(hours(listDaySlots(taken, P2, WED, NOW, 1))).toContain(10);
    expect(hours(listDaySlots(taken, P2, WED, NOW, 2))).not.toContain(10);
  });

  it("ignores free (transparent), cancelled, self-declined and working-location events, and the excluded event", () => {
    const out = occupancyFromEvents(
      [
        ev({ summary: "Lunch", transparency: "transparent" }),
        ev({ status: "cancelled" }),
        ev({ summary: "Talk", attendees: [{ self: true, responseStatus: "declined" }] }),
        ev({ summary: "Office", eventType: "workingLocation" }),
        ev({ id: "mine" }),
      ],
      P2,
      { excludeEventId: "mine" },
    );
    expect(out).toEqual({ blocks: [], seats: [], homeVisits: [] });
  });

  it("blocks a whole Singapore day for an all-day busy event", () => {
    const out = occupancyFromEvents(
      [{ id: "h", summary: "Closed", start: { date: "2026-12-09" }, end: { date: "2026-12-10" } }],
      P2,
    );
    expect(out.blocks).toEqual([{ startMs: at(0), endMs: sgtLocalToUtcMs(2026, 12, 10, 0) }]);
  });
});

describe("the booked event carries its party", () => {
  it("stamps the party size privately and writes it in the description", () => {
    const body = buildEventInsertBody({
      startIso: iso(10),
      endIso: iso(12),
      summary: "Ada Tan - Mpillow Customisation",
      locationAddress: "1 Studio Rd",
      guestName: "Ada Tan",
      phone: "+6591234567",
      partySize: 3,
    });
    expect(body.extendedProperties?.private.mpPartySize).toBe("3");
    expect(body.description).toContain("Party size: 3 people");
    expect(partySizeOf(body.extendedProperties?.private)).toBe(3);
    expect(partySizeOf({})).toBe(1);
    expect(partySizeOf({ mpPartySize: "zero" })).toBe(1);
  });
});

describe("Admin calendar selections", () => {
  it("reads the calendar's Singapore wall time as the real instant, eight hours earlier in UTC", async () => {
    const { calendarWallToInstant, instantToCalendarWall } = await import("../slots");
    const dragged = new Date("2026-12-11T11:30:00.000Z");
    expect(calendarWallToInstant(dragged).toISOString()).toBe("2026-12-11T03:30:00.000Z");
    expect(instantToCalendarWall("2026-12-11T03:30:00.000Z")).toBe("2026-12-11T11:30:00");
  });
});
