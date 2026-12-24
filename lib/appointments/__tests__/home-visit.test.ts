import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ settings: vi.fn() }));
vi.mock("@/lib/appointments/google-auth", () => ({ getGoogleAccessToken: vi.fn(async () => "t") }));
vi.mock("@/lib/appointments/settings-store", () => ({ getAppointmentSettings: h.settings }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));

const {
  listOccupancy,
  mapGCalItemToGuestEvent,
  mapGCalItemToRangeEvent,
  moveEvent,
  occupancyFromEvents,
  toGuestBooking,
  venueForEvent,
} = await import("@/lib/appointments/calendar");
const { homeAddressSchema } = await import("@/lib/appointments/home-address");
const {
  formatHomeAddress,
  homeVisitAreaCheck,
  homeVisitNotes,
  homeVisitPayState,
  homeVisitSpanMinutes,
  isHomeVisit,
  parseSgPostalCode,
} = await import("@/lib/appointments/home-visit");
const { loadHomeVisitOffer } = await import("@/lib/appointments/home-visit-offer");
const { mergeMyBookings } = await import("@/lib/appointments/my-bookings");
const { DEFAULT_APPOINTMENT_SETTINGS, appointmentSettingsToStored, parseAppointmentSettings } = await import(
  "@/lib/appointments/settings"
);
const {
  bookedHomeVisit,
  buildEventInsertBody,
  isOfferableHomeVisitSlot,
  listDaySlots,
  listHomeVisitDaySlots,
  monthOpenDays,
  sgtLocalToUtcMs,
  suggestNextDays,
} = await import("@/lib/appointments/slots");
const { matchAppointmentType } = await import("@/lib/appointments/type");

const D = { ...DEFAULT_APPOINTMENT_SETTINGS, homeVisitsEnabled: true, homeVisitLeadDays: 2 };
const S = { ...D, homeVisitMinutes: 90, homeVisitExtraPersonMinutes: 30, homeVisitsPerDay: 10 };
const WED = { y: 2027, m: 1, d: 6 };
const NOW = new Date(sgtLocalToUtcMs(2027, 1, 1, 9, 0));
const at = (hour: number, minute = 0) => sgtLocalToUtcMs(WED.y, WED.m, WED.d, hour, minute);
const iso = (hour: number, minute = 0) => new Date(at(hour, minute)).toISOString();
const starts = (slots: { startIso: string }[]) => slots.map((s) => (Date.parse(s.startIso) - at(0)) / 3_600_000);
const ADDRESS = "Blk 123 Example Street 4, #05-67, Singapore 560123";

const event = (id: string, from: number, to: number, extra: Record<string, unknown> = {}) => ({
  id,
  summary: "Ada Tan - Mpillow Customisation",
  start: { dateTime: new Date(from).toISOString() },
  end: { dateTime: new Date(to).toISOString() },
  ...extra,
});
const homeEvent = (id: string, from: number, to: number, extra: Record<string, unknown> = {}) =>
  event(id, from, to, {
    summary: "Ada Tan - Mpillow Customisation (Home visit)",
    location: ADDRESS,
    description: "Name: Ada Tan\nPhone: +6591234567",
    attendees: [{ email: "ada@example.com", displayName: "Ada Tan" }],
    extendedProperties: { private: { mpVisit: "home", mpPartySize: "4" } },
    ...extra,
  });
const block = (from: number, to: number) => event("block", from, to, { summary: "Blocked" });

afterEach(() => vi.unstubAllGlobals());

describe("home visit settings", () => {
  it("is off by default, with the PRD's defaults for missing keys", () => {
    expect(parseAppointmentSettings({})).toMatchObject({
      homeVisitsEnabled: false,
      homeVisitMinutes: 180,
      homeVisitExtraPersonMinutes: 0,
      homeVisitTravelMinutes: 30,
      homeVisitLeadDays: 30,
      homeVisitSeats: 1,
      homeVisitsPerDay: 1,
      homeVisitExcludedSectors: [],
    });
  });

  it("round-trips through storage, zeros included", () => {
    const set = {
      homeVisitsEnabled: true,
      homeVisitMinutes: 75,
      homeVisitExtraPersonMinutes: 0,
      homeVisitTravelMinutes: 0,
      homeVisitLeadDays: 0,
      homeVisitSeats: 2,
      homeVisitsPerDay: 3,
      homeVisitExcludedSectors: ["01", "62"],
    };
    expect(parseAppointmentSettings(appointmentSettingsToStored({ ...S, ...set }))).toMatchObject(set);
    expect(parseAppointmentSettings(appointmentSettingsToStored(S)).homeVisitExcludedSectors).toEqual([]);
  });

  it("reads a stored value outside its bounds as the default", () => {
    expect(
      parseAppointmentSettings({
        appointments_home_visit_minutes: "29",
        appointments_home_visit_extra_person_minutes: "121",
        appointments_home_visit_travel_minutes: "-1",
        appointments_home_visit_lead_days: "91",
        appointments_home_visit_seats: "0",
        appointments_home_visits_per_day: "0",
        appointments_home_visit_excluded_sectors: "62, 1,abc,62,05",
      }),
    ).toMatchObject({
      homeVisitMinutes: 180,
      homeVisitExtraPersonMinutes: 0,
      homeVisitTravelMinutes: 30,
      homeVisitLeadDays: 30,
      homeVisitSeats: 1,
      homeVisitsPerDay: 1,
      homeVisitExcludedSectors: ["05", "62"],
    });
  });
});

describe("postal codes", () => {
  it("accepts six digits in a real sector, trimmed", () => {
    expect(parseSgPostalCode(" 560123 ")).toEqual({ postalCode: "560123", sector: "56" });
    expect(parseSgPostalCode("018956")).toEqual({ postalCode: "018956", sector: "01" });
    expect(parseSgPostalCode("829999")?.sector).toBe("82");
  });

  it.each(["56012", "5601234", "56O123", "000123", "740123", "830123", ""])("refuses %j", (postal) => {
    expect(parseSgPostalCode(postal)).toBeNull();
    expect(homeVisitAreaCheck(postal, S)).toBe("invalid");
  });

  it("tells an excluded sector from an invalid code", () => {
    const settings = { ...S, homeVisitExcludedSectors: ["62"] };
    expect(homeVisitAreaCheck("620123", settings)).toBe("outside");
    expect(homeVisitAreaCheck("560123", settings)).toBe("ok");
  });
});

describe("home address", () => {
  const valid = { postalCode: "560123", street: "Blk 123 Example Street 4" };

  it("trims, drops empty optional lines and formats on one line", () => {
    const parsed = homeAddressSchema.parse({ postalCode: " 560123 ", street: ` ${valid.street} `, unit: " #05-67 ", accessNotes: "  " });
    expect(parsed).toEqual({ ...valid, unit: "#05-67", accessNotes: undefined });
    expect(formatHomeAddress(parsed)).toBe(ADDRESS);
    expect(formatHomeAddress(valid)).toBe("Blk 123 Example Street 4, Singapore 560123");
  });

  it.each([
    { ...valid, street: "ab" },
    { ...valid, street: "a".repeat(201) },
    { ...valid, street: "Blk 1\nPhone: 91112222" },
    { ...valid, unit: "1".repeat(21) },
    { ...valid, unit: "#05\n67" },
    { ...valid, accessNotes: "a".repeat(301) },
    { postalCode: "560123" },
  ])("refuses a bad address (%#)", (address) => {
    expect(homeAddressSchema.safeParse(address).success).toBe(false);
  });

  it("mentions the fee only above 0", () => {
    expect(homeVisitNotes(valid)).toEqual(["Home visit"]);
    const note = { state: "paid" as const, orderNumber: "MP-1" };
    expect(homeVisitNotes(valid, { ...note, fee: 0 })).toEqual(["Home visit"]);
    expect(homeVisitNotes(valid, { ...note, fee: 40 })).toContain("Home visit fee: $40, paid online. Order #MP-1");
    expect(homeVisitNotes(valid, { ...note, fee: 42.5 })).toContain("Home visit fee: $42.50, paid online. Order #MP-1");
    expect(homeVisitNotes(valid, { fee: 40, state: "awaiting", orderNumber: "MP-1" }).join("\n")).toMatch(
      /\$40, not paid yet\. Order #MP-1\. This is a hold, not a booking\./,
    );
  });
});

describe("homeVisitSpanMinutes", () => {
  it("is 90, 120, 150 and 180 minutes for 1 to 4 people", () => {
    expect([1, 2, 3, 4].map((p) => homeVisitSpanMinutes(p, S))).toEqual([90, 120, 150, 180]);
  });
});

describe("listHomeVisitDaySlots", () => {
  const list = (items: Parameters<typeof occupancyFromEvents>[0], settings = S, party = 1) =>
    listHomeVisitDaySlots(occupancyFromEvents(items, settings), settings, WED, NOW, party);

  it("starts on the studio's steps and ends inside the window, travel aside", () => {
    const slots = list([]);
    expect(starts(slots)).toEqual([10, 11, 12, 13, 14, 15, 16, 17]);
    expect(slots[0]).toEqual({ id: `slot_${iso(10)}`, startIso: iso(10), endIso: iso(11, 30) });
    expect(starts(list([], S, 4)).at(-1)).toBe(16);
  });

  it("needs a month's notice by default: 30 Singapore calendar days", () => {
    const month = { ...S, homeVisitLeadDays: DEFAULT_APPOINTMENT_SETTINGS.homeVisitLeadDays };
    const bookingOn = (m: number, d: number) => new Date(sgtLocalToUtcMs(m === 12 ? 2026 : 2027, m, d, 9, 0));
    expect(listHomeVisitDaySlots([], month, WED, bookingOn(1, 1))).toEqual([]);
    expect(listHomeVisitDaySlots([], month, WED, bookingOn(12, 8))).toEqual([]);
    expect(listHomeVisitDaySlots([], month, WED, bookingOn(12, 7))).toHaveLength(8);
  });

  it("lets a booked visit move with two days' notice, whatever notice a new booking needs", () => {
    const month = { ...S, homeVisitLeadDays: 30 };
    const moving = { spanMinutes: 90 };
    const twoDaysBefore = new Date(sgtLocalToUtcMs(2027, 1, 4, 9, 0));
    expect(listHomeVisitDaySlots([], month, WED, twoDaysBefore)).toEqual([]);
    expect(listHomeVisitDaySlots([], month, WED, twoDaysBefore, 1, moving)).toHaveLength(8);
    expect(listHomeVisitDaySlots([], month, { ...WED, d: 5 }, twoDaysBefore, 1, moving)).toEqual([]);
    expect(listHomeVisitDaySlots([], { ...S, homeVisitLeadDays: 0 }, { ...WED, d: 5 }, twoDaysBefore, 1, moving)).not.toEqual([]);
  });

  it("counts the notice in Singapore calendar days, whatever the hour", () => {
    const lateOn = (d: number) => new Date(sgtLocalToUtcMs(2027, 1, d, 23, 30));
    expect(listHomeVisitDaySlots([], S, WED, new Date(at(0, 30)))).toEqual([]);
    expect(listHomeVisitDaySlots([], S, WED, lateOn(5))).toEqual([]);
    expect(listHomeVisitDaySlots([], S, WED, lateOn(4))).toHaveLength(8);
  });

  it("with no notice needed, still never offers a time that has passed", () => {
    expect(starts(listHomeVisitDaySlots([], { ...S, homeVisitLeadDays: 0 }, WED, new Date(at(14))))).toEqual([15, 16, 17]);
  });

  it("refuses a time whose trip meets a studio slot with too few seats left", () => {
    const one = event("a", at(14), at(15));
    expect(starts(list([one]))).toContain(14);
    expect(starts(list([one], { ...S, homeVisitSeats: 2 }))).toEqual([10, 11, 12, 16, 17]);
    const full = event("a", at(14), at(15), { extendedProperties: { private: { mpPartySize: "2" } } });
    expect(starts(list([full]))).toEqual([10, 11, 12, 16, 17]);
  });

  it("refuses a full booking before opening that the travel out would meet", () => {
    const early = event("a", at(9), at(10), { extendedProperties: { private: { mpPartySize: "2" } } });
    expect(starts(list([early]))[0]).toBe(11);
  });

  it("keeps travel clear of calendar blocks and blocked ranges", () => {
    expect(starts(list([block(at(11, 45), at(12))]))).toEqual([13, 14, 15, 16, 17]);
    const blockedRanges = [{ start: iso(9, 30), end: iso(9, 45) }];
    expect(starts(list([], { ...S, blockedRanges }))[0]).toBe(11);
  });

  it("allows two visits whose travel only touches, and refuses an overlap", () => {
    const morning = homeEvent("h", at(10), at(12));
    expect(starts(list([morning]))).toEqual([13, 14, 15, 16, 17]);
    expect(starts(list([morning], { ...S, homeVisitSeats: 2 }))).toEqual([13, 14, 15, 16, 17]);
    expect(starts(list([homeEvent("h", at(10), at(12, 15))]))).toEqual([14, 15, 16, 17]);
  });

  it("leaves the visit being changed out", () => {
    const own = homeEvent("mine", at(10), at(12));
    const occ = occupancyFromEvents([own], S, { excludeEventId: "mine" });
    expect(starts(listHomeVisitDaySlots(occ, S, WED, NOW))).toContain(10);
  });

  it("offers nothing while home visits are off", () => {
    const off = { ...S, homeVisitsEnabled: false };
    expect(list([], off)).toEqual([]);
    expect(monthOpenDays([], off, { y: 2027, m: 1 }, NOW, 1, "home")).toEqual([]);
    expect(isOfferableHomeVisitSlot(iso(10), iso(11, 30), off, NOW, 1)).toBe(false);
  });

  it("accepts only the party's own span as offerable", () => {
    expect(isOfferableHomeVisitSlot(iso(10), iso(11, 30), S, NOW, 1)).toBe(true);
    expect(isOfferableHomeVisitSlot(iso(10), iso(11), S, NOW, 1)).toBe(false);
    expect(isOfferableHomeVisitSlot(iso(10, 30), iso(12), S, NOW, 1)).toBe(false);
  });
});

describe("a home visit's seats in the studio", () => {
  const visit = homeEvent("h", at(11), at(12, 30));
  const studio = (seats: number, party: number) => {
    const settings = { ...S, homeVisitSeats: seats };
    return starts(listDaySlots(occupancyFromEvents([visit], settings), settings, WED, NOW, party));
  };

  it("takes one seat of two, travel included, whatever the visit's own party", () => {
    expect(studio(1, 1)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18]);
    expect(studio(1, 2)).toEqual([13, 14, 15, 16, 17, 18]);
  });

  it("takes every seat when the visit needs both", () => {
    expect(studio(2, 1)).toEqual([13, 14, 15, 16, 17, 18]);
  });

  it("asks Google for visits just outside the time asked about, whose travel reaches into it", async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () => Response.json({ items: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await listOccupancy(iso(12), iso(13), S);
    const q = new URL(fetchMock.mock.calls[0]![0]).searchParams;
    expect(Date.parse(q.get("timeMin")!)).toBeLessThanOrEqual(at(11, 30));
    expect(Date.parse(q.get("timeMax")!)).toBeGreaterThanOrEqual(at(13, 30));
  });
});

describe("seats away with two home visits on one day", () => {
  const morning = homeEvent("a", at(10), at(12));
  const afternoon = homeEvent("b", at(13), at(14, 30));

  it("takes a visit's seats once from a studio slot that two touching trips share", () => {
    const occ = occupancyFromEvents([morning, afternoon], S);
    expect(starts(listDaySlots(occ, S, WED, NOW, 1))).toContain(12);
    expect(starts(listDaySlots(occ, S, WED, NOW, 2))).not.toContain(12);
  });

  it("counts both when Staff put two at the same moment", () => {
    const occ = occupancyFromEvents([morning, homeEvent("b", at(11), at(12, 30))], S);
    expect(starts(listDaySlots(occ, S, WED, NOW, 1))).not.toContain(11);
  });

  it("answers the same whichever of a studio booking and a home visit is booked first", () => {
    const checked: boolean[] = [];
    for (const party of [1, 2, 3]) {
      for (let studioAt = 10; studioAt <= 17; studioAt++) {
        for (let homeAt = 13; homeAt <= 17; homeAt++) {
          const span = party > 2 ? 2 : 1;
          const studio = event("s", at(studioAt), at(studioAt + span), {
            extendedProperties: { private: { mpPartySize: String(party) } },
          });
          const visit = homeEvent("b", at(homeAt), at(homeAt, 90));
          const studioLast = starts(listDaySlots(occupancyFromEvents([morning, visit], S), S, WED, NOW, party)).includes(studioAt);
          const studioFirst = starts(listDaySlots(occupancyFromEvents([morning], S), S, WED, NOW, party)).includes(studioAt);
          const homeLast = starts(listHomeVisitDaySlots(occupancyFromEvents([morning, studio], S), S, WED, NOW)).includes(homeAt);
          if (!studioFirst) continue;
          expect([party, studioAt, homeAt, homeLast]).toEqual([party, studioAt, homeAt, studioLast]);
          checked.push(homeLast);
        }
      }
    }
    expect(new Set(checked)).toEqual(new Set([true, false]));
  });
});

describe("home visit seats set above the people per time slot", () => {
  const tooMany = { ...S, homeVisitSeats: 4, slotCapacity: 2 };

  it("still offers home visits, each taking the whole slot", () => {
    expect(starts(listHomeVisitDaySlots([], tooMany, WED, NOW))).toEqual([10, 11, 12, 13, 14, 15, 16, 17]);
    const visit = occupancyFromEvents([homeEvent("h", at(11), at(12, 30))], tooMany);
    expect(starts(listDaySlots(visit, tooMany, WED, NOW))).toEqual([13, 14, 15, 16, 17, 18]);
  });

  it("still refuses one beside a studio booking", () => {
    const one = occupancyFromEvents([event("s", at(14), at(15))], tooMany);
    expect(starts(listHomeVisitDaySlots(one, tooMany, WED, NOW))).not.toContain(14);
  });
});

describe("the travel out on the day itself", () => {
  const sameDay = { ...S, homeVisitLeadDays: 0 };
  const from = (hour: number, minute: number) => starts(listHomeVisitDaySlots([], sameDay, WED, new Date(at(hour, minute))));

  it("offers a time only while the team can still leave for it", () => {
    expect(from(14, 29)).toEqual([15, 16, 17]);
    expect(from(14, 30)).toEqual([16, 17]);
    expect(from(14, 45)).toEqual([16, 17]);
  });
});

describe("home visits per day", () => {
  const THU = { ...WED, d: 7 };
  const booked = homeEvent("h", at(10), at(13));
  const list = (events: Parameters<typeof occupancyFromEvents>[0], settings = D, day = WED) =>
    starts(listHomeVisitDaySlots(occupancyFromEvents(events, settings), settings, day, NOW)).map((h) => h % 24);

  it("is three hours for one person or four, by default", () => {
    expect([1, 2, 3, 4].map((party) => homeVisitSpanMinutes(party, D))).toEqual([180, 180, 180, 180]);
    expect(list([])).toEqual([10, 11, 12, 13, 14, 15, 16]);
    expect(isOfferableHomeVisitSlot(iso(10), iso(13), D, NOW, 4)).toBe(true);
    expect(isOfferableHomeVisitSlot(iso(10), iso(11, 30), D, NOW, 1)).toBe(false);
  });

  it("offers no time on a day that has its one visit, and leaves the next day open", () => {
    expect(list([booked])).toEqual([]);
    expect(list([booked], D, THU)).toEqual([10, 11, 12, 13, 14, 15, 16]);
    const open = monthOpenDays(occupancyFromEvents([booked], D), D, { y: 2027, m: 1 }, NOW, 1, "home").map((d) => d.date);
    expect(open).not.toContain("2027-01-06");
    expect(open).toContain("2027-01-07");
  });

  it("offers the rest of the day when two a day are allowed, and none after the second", () => {
    const two = { ...D, homeVisitsPerDay: 2 };
    expect(list([booked], two)).toEqual([14, 15, 16]);
    expect(list([booked, homeEvent("b", at(14), at(17))], two)).toEqual([]);
  });

  it("counts a visit on the Singapore day it starts, at any hour", () => {
    expect(list([homeEvent("late", at(23), at(26))])).toEqual([]);
    expect(list([homeEvent("late", at(23), at(26))], D, THU)).toEqual([10, 11, 12, 13, 14, 15, 16]);
    expect(list([homeEvent("early", at(0), at(3))])).toEqual([]);
  });

  it("does not count a studio booking, a cancelled visit or the visit being moved", () => {
    expect(list([event("s", at(17), at(18))])).toEqual([10, 11, 12, 13, 14, 15, 16]);
    expect(list([{ ...booked, status: "cancelled" }])).toEqual([10, 11, 12, 13, 14, 15, 16]);
    const moved = occupancyFromEvents([booked], D, { excludeEventId: "h" });
    expect(starts(listHomeVisitDaySlots(moved, D, WED, NOW, 1, bookedHomeVisit({ startsAt: iso(10), endsAt: iso(13) })))).toContain(15);
  });

  it("reads a stored number of visits a day, and the default outside 1 to 10", () => {
    const read = (value: string) => parseAppointmentSettings({ appointments_home_visits_per_day: value }).homeVisitsPerDay;
    expect(["3", "10", "11", "1.5", ""].map(read)).toEqual([3, 10, 1, 1, 1]);
  });
});

describe("moving a home visit that is already booked", () => {
  const off = { ...S, homeVisitsEnabled: false };
  const moving = bookedHomeVisit({ startsAt: iso(10), endsAt: iso(13) });

  it("lists times while the service is off, where a new booking gets none", () => {
    expect(listHomeVisitDaySlots([], off, WED, NOW, 1)).toEqual([]);
    expect(starts(listHomeVisitDaySlots([], off, WED, NOW, 1, moving))).toEqual([10, 11, 12, 13, 14, 15, 16]);
    expect(monthOpenDays([], off, { y: 2027, m: 1 }, NOW, 1, "home", moving)[0]?.date).toBe("2027-01-03");
    expect(suggestNextDays([], off, { visit: "home", moving }, NOW)[0]?.date).toBe("2027-01-03");
  });

  it("keeps the visit's own length, even one Staff made longer than its party needs", () => {
    const [first] = listHomeVisitDaySlots([], S, WED, NOW, 1, moving);
    expect(first).toMatchObject({ startIso: iso(10), endIso: iso(13) });
    expect(isOfferableHomeVisitSlot(iso(10), iso(13), off, NOW, 1, moving)).toBe(true);
    expect(isOfferableHomeVisitSlot(iso(10), iso(11, 30), off, NOW, 1, moving)).toBe(false);
    const block3pm = occupancyFromEvents([block(at(15), at(16))], S);
    expect(starts(listHomeVisitDaySlots(block3pm, S, WED, NOW, 1, moving))).toEqual([10, 11]);
  });

  it("keeps the notice days", () => {
    expect(listHomeVisitDaySlots([], off, WED, new Date(at(0) - 86_400_000), 1, moving)).toEqual([]);
  });
});

describe("a home visit's calendar event", () => {
  const visit = homeEvent("h", at(11), at(12, 30));

  it("types as a customisation and reads as a home visit at no Location, even at a studio's address", () => {
    expect(matchAppointmentType(visit.summary, S)?.type).toBe("customisation");
    const studio = { id: "loc-1", name: "Studio", address: ADDRESS };
    expect(mapGCalItemToRangeEvent(visit, S, { locations: [studio] })).toMatchObject({
      kind: "appointment",
      visit: "home",
      locationId: null,
      locationName: "Home visit",
    });
    expect(mapGCalItemToGuestEvent(visit, S)?.visit).toBe("home");
    expect(toGuestBooking(visit)).toMatchObject({ visit: "home", locationId: null });
    expect(toGuestBooking(event("s", at(11), at(12)))?.visit).toBe("studio");
    expect(isHomeVisit(undefined)).toBe(false);
  });

  it("reads the guest's phone from its own line, never the address", () => {
    const noted = { ...visit, location: "Blk 9 +65 9000 1111", description: "Access notes: call +65 8111 2222<br>Phone: 91234567" };
    expect(mapGCalItemToGuestEvent(noted, S)?.phone).toBe("+6591234567");
    expect(mapGCalItemToGuestEvent({ ...noted, description: "Name: Ada" }, S)).toBeNull();
  });

  it("is named by the reminder as your home, never the address or the showroom", () => {
    expect(venueForEvent(ADDRESS, "Showroom", "home")).toBe("your home");
    expect(venueForEvent(null, "Showroom", "home")).toBe("your home");
    expect(venueForEvent(null, "Showroom", "studio")).toBe("Showroom");
  });

  it("shows in My bookings as a home visit without the address", () => {
    const [mine] = mergeMyBookings({
      readjustments: [],
      events: [toGuestBooking(visit)!],
      locationNames: new Map(),
      settings: S,
      now: NOW,
    });
    expect(mine).toMatchObject({ visit: "home", locationName: "Home visit", locationId: null, partySize: 4 });
    expect(JSON.stringify(mine)).not.toContain("Example Street");
  });

  it("moves in time only: the address stays and no Location is stamped", async () => {
    const fetchMock = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    await moveEvent("h", iso(14), iso(15, 30), { id: "loc-1", address: "1 Studio Rd" }, { mpVisit: "home", mpPartySize: "1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("sendUpdates=all");
    expect(JSON.parse(String(init.body))).toEqual({
      start: { dateTime: iso(14), timeZone: "Asia/Singapore" },
      end: { dateTime: iso(15, 30), timeZone: "Asia/Singapore" },
    });
  });
});

describe("a time held while the customer pays the fee", () => {
  const payBy = new Date(NOW.getTime() + 36 * 60_000).toISOString();
  const hold = (priv: Record<string, string> = {}) => ({
    id: "hold-1",
    summary: "Awaiting payment: Ada Tan - Customisation (Home visit)",
    description: "Name: Ada Tan\nPhone: +6591234567\nEmail: ada@example.com",
    start: { dateTime: new Date(at(14)).toISOString() },
    end: { dateTime: new Date(at(17)).toISOString() },
    extendedProperties: { private: { mpVisit: "home", mpPay: "awaiting", mpPayBy: payBy, mpOrder: "o-1", ...priv } },
  });
  const later = NOW.getTime() + 40 * 60_000;

  it("is awaiting until its time runs out, then lapsed; paid stays paid; other events have no state", () => {
    const priv = hold().extendedProperties.private;
    expect(homeVisitPayState(priv, NOW.getTime())).toBe("awaiting");
    expect(homeVisitPayState(priv, later)).toBe("lapsed");
    expect(homeVisitPayState({ ...priv, mpPayBy: "soon" }, NOW.getTime())).toBe("lapsed");
    expect(homeVisitPayState({ ...priv, mpPay: "paid" }, later)).toBe("paid");
    expect(homeVisitPayState({ mpVisit: "home" }, later)).toBe("none");
    expect(homeVisitPayState(undefined, later)).toBe("none");
  });

  it("is written with no invite and the marks that make it a hold", () => {
    const body = buildEventInsertBody({
      startIso: new Date(at(14)).toISOString(),
      endIso: new Date(at(17)).toISOString(),
      summary: "Awaiting payment: Ada Tan - Customisation (Home visit)",
      locationAddress: "1 Example Lane, Singapore 560123",
      guestName: "Ada Tan",
      phone: "+6591234567",
      email: "ada@example.com",
      visit: "home",
      partySize: 1,
      hold: { payBy, orderId: "o-1" },
    });
    expect(body).not.toHaveProperty("attendees");
    expect(body.extendedProperties).toEqual({
      private: { mpVisit: "home", mpPartySize: "1", mpPay: "awaiting", mpPayBy: payBy, mpOrder: "o-1" },
    });
    expect(body.description).toContain("Email: ada@example.com");
  });

  it("takes the day's one home visit while it is live, and gives it back when it runs out", () => {
    const live = occupancyFromEvents([hold()], D, { nowMs: NOW.getTime() });
    expect(live.homeVisits).toHaveLength(1);
    expect(listHomeVisitDaySlots(live, D, WED, NOW)).toEqual([]);

    const lapsed = occupancyFromEvents([hold()], D, { nowMs: later });
    expect(lapsed).toEqual({ blocks: [], seats: [], homeVisits: [] });
    expect(listHomeVisitDaySlots(lapsed, D, WED, NOW).length).toBeGreaterThan(0);

    const paid = occupancyFromEvents([hold({ mpPay: "paid" })], D, { nowMs: later });
    expect(paid.homeVisits).toHaveLength(1);
  });

  it("gets no reminder, is not the customer's booking to see or move while unpaid, and is hidden from Staff once it has run out", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    expect(mapGCalItemToGuestEvent(hold(), D)).toBeNull();
    expect(mapGCalItemToGuestEvent(hold({ mpPay: "paid" }), D)).toMatchObject({ visit: "home", phone: "+6591234567" });
    expect(toGuestBooking(hold())).toBeNull();
    expect(toGuestBooking(hold({ mpPay: "paid" }))).toMatchObject({ guestEmail: "ada@example.com", visit: "home" });
    expect(
      mergeMyBookings({
        readjustments: [],
        events: [hold(), hold({ mpPay: "paid" })].map(toGuestBooking).filter((b) => b !== null),
        locationNames: new Map(),
        settings: D,
        now: NOW,
      }),
    ).toHaveLength(1);

    expect(mapGCalItemToRangeEvent(hold(), D, { nowMs: NOW.getTime() })).toMatchObject({
      summary: "Awaiting payment: Ada Tan - Customisation (Home visit)",
      kind: "appointment",
      visit: "home",
    });
    expect(mapGCalItemToRangeEvent(hold(), D, { nowMs: later })).toBeNull();
    vi.useRealTimers();
  });
});

describe("loadHomeVisitOffer", () => {
  it("reads the settings, and is off when they cannot be read", async () => {
    h.settings.mockResolvedValueOnce({ ...S, homeVisitMinutes: 75 });
    expect(await loadHomeVisitOffer()).toEqual({ enabled: true, visitMinutes: 75, extraPersonMinutes: 30, leadDays: 2 });
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    h.settings.mockRejectedValueOnce(new Error("db down"));
    expect((await loadHomeVisitOffer()).enabled).toBe(false);
  });
});
