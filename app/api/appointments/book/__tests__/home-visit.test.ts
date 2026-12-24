import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sgtLocalToUtcMs } from "@/lib/appointments/slots";
import { resetRateLimits } from "@/lib/rate-limit";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  stored: {} as Record<string, string>,
  fee: null as number | null,
  items: [] as Record<string, unknown>[],
  inserted: [] as Record<string, unknown>[],
  getLocation: vi.fn(async () => ({ id: "loc-1", name: "Studio", address: "1 Road", bookable: true })),
  morningOf: vi.fn(async () => true),
}));

const chain = () => {
  const c: Row = {};
  for (const k of ["select", "eq", "gt", "lt", "neq"]) c[k] = () => c;
  c.in = async () => ({ data: Object.entries(h.stored).map(([key, value]) => ({ key, value })), error: null });
  c.maybeSingle = async () => ({ data: h.fee === null ? null : { msrp: h.fee }, error: null });
  c.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve);
  return c;
};

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({ rpc: async () => ({ data: false, error: null }), from: chain }),
}));
vi.mock("@/lib/locations", () => ({ getLocation: h.getLocation }));
vi.mock("@/lib/appointments/google-auth", () => ({ getGoogleAccessToken: async () => "t" }));
vi.mock("@/lib/appointments/settings-store", () => ({ getAppointmentSettings: vi.fn() }));
vi.mock("@/lib/appointments/contacts", () => ({ syncGuestContact: async () => "created" }));
vi.mock("@/lib/appointments/reminders-db", () => ({ upsertPendingReminder: async () => ({}) }));
vi.mock("@/lib/appointments/remind", () => ({ sendDayBeforeReminder: vi.fn(), sendMorningOfReminder: h.morningOf }));
vi.mock("@/lib/appointments/whatsapp", () => ({ sendTemplateMessage: vi.fn() }));
vi.mock("@/lib/appointments/phone", async (orig) => ({
  ...(await orig<typeof import("@/lib/appointments/phone")>()),
  isPhoneAllowed: () => true,
}));
vi.mock("@/lib/marketing-consent/consent", () => ({ recordBoxConsentByEmail: vi.fn() }));

const { POST } = await import("@/app/api/appointments/book/route");

const at = (hour: number, minute = 0) => new Date(sgtLocalToUtcMs(2027, 1, 6, hour, minute)).toISOString();
const ADDRESS = "Blk 123 Example Street 4, #05-67, Singapore 560123";
const home_address = {
  postalCode: "560123",
  street: "Blk 123 Example Street 4",
  unit: "#05-67",
  accessNotes: "Lift lobby B",
};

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
        email: "ada@example.com",
        ...extra,
      }),
    }),
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(sgtLocalToUtcMs(2027, 1, 1, 9, 0)));
  resetRateLimits();
  h.stored = { appointments_home_visits_enabled: "true" };
  h.fee = null;
  h.items = [];
  h.inserted = [];
  h.getLocation.mockClear();
  h.morningOf.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json({ items: h.items });
      h.inserted.push(JSON.parse(String(init.body)) as Row);
      return Response.json({ id: "ev-1" });
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const refused = async (res: Response) => [res.status, ((await res.json()) as { code?: string }).code];

describe("POST /api/appointments/book — visit: home", () => {
  it("writes the visit to the calendar at the customer's address, with no Location", async () => {
    const res = await post({ party_size: 2, location_id: "loc-1", end_iso: at(15), language_preference: "mandarin" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, eventId: "ev-1", startIso: at(14), endIso: at(17), partySize: 2 });
    expect(JSON.stringify(body)).not.toContain("Example Street");
    expect(h.getLocation).not.toHaveBeenCalled();

    const [event] = h.inserted;
    expect(event).toMatchObject({
      summary: "Ada Tan - Mpillow Customisation (Home visit)",
      location: ADDRESS,
      start: { dateTime: at(14) },
      end: { dateTime: at(17) },
      attendees: [{ email: "ada@example.com" }],
    });
    expect(event!.extendedProperties).toEqual({ private: { mpVisit: "home", mpPartySize: "2" } });
    const lines = String(event!.description).split("\n");
    expect(lines).toEqual(
      expect.arrayContaining([
        "Phone: +6591234567",
        "Party size: 2 people",
        "Home visit",
        "Unit: #05-67",
        "Access notes: Lift lobby B",
        "Language preference: Mandarin",
      ]),
    );
    expect(event!.description).not.toContain("Home visit fee");
  });

  it("quotes the Home visit fee from Costings on the event, and says it is paid in person", async () => {
    h.fee = 40;
    const res = await post();
    expect(res.status).toBe(200);
    expect(String(h.inserted[0]!.description).split("\n")).toContain(
      "Home visit fee: $40, paid in person at the visit",
    );
    expect(JSON.stringify(await res.json())).not.toContain("40");
  });

  it("says nothing about a fee when the fee is $0", async () => {
    h.fee = 0;
    await post();
    expect(h.inserted[0]!.description).not.toContain("fee");
  });

  it("leaves out the unit and access notes lines when there are none", async () => {
    await post({ home_address: { postalCode: "560123", street: "8 Example Lane", unit: "", accessNotes: " " } });
    expect(h.inserted[0]).toMatchObject({ location: "8 Example Lane, Singapore 560123" });
    expect(h.inserted[0]!.description).not.toMatch(/Unit:|Access notes:/);
  });

  it("says only \"your home\" in a morning reminder sent at once, so Meta never gets the address", async () => {
    h.stored.appointments_home_visit_lead_days = "0";
    vi.setSystemTime(new Date(at(9, 30)));
    expect((await post()).status).toBe(200);
    expect(h.morningOf).toHaveBeenCalledWith(expect.objectContaining({ venue: "your home" }));
    expect(JSON.stringify(h.morningOf.mock.calls)).not.toContain("Example Street");
  });

  it("refuses with a code while home visits are off", async () => {
    h.stored = {};
    expect(await refused(await post())).toEqual([409, "home_visits_disabled"]);
  });

  it("refuses an invalid postal code and one outside the area, each with its code", async () => {
    expect(await refused(await post({ home_address: { ...home_address, postalCode: "740123" } }))).toEqual([400, "postal_invalid"]);
    expect(await refused(await post({ home_address: { ...home_address, postalCode: "" } }))).toEqual([400, "postal_invalid"]);
    h.stored.appointments_home_visit_excluded_sectors = "56";
    expect(await refused(await post())).toEqual([409, "postal_outside"]);
  });

  it("400s without an address, for a re-adjustment, and for a visit it does not know", async () => {
    expect((await post({ home_address: undefined })).status).toBe(400);
    expect(await refused(await post({ appointment_type: "readjustment" }))).toEqual([400, "readjustment_requires_sign_in"]);
    expect((await post({ visit: "office", location_id: "loc-1" })).status).toBe(400);
  });

  it("400s a time that is no home visit slot: too soon, or ending after closing", async () => {
    expect((await post({ start_iso: at(18) })).status).toBe(400);
    vi.setSystemTime(new Date(sgtLocalToUtcMs(2027, 1, 5, 9, 0)));
    expect((await post()).status).toBe(400);
  });

  it("409s when another visit's travel or a full studio slot is in the way", async () => {
    const taken = (extra: Row) => [{ id: "x", summary: "Bo - Mpillow Customisation", ...extra }];
    h.items = taken({
      start: { dateTime: at(11, 30) },
      end: { dateTime: at(13, 15) },
      extendedProperties: { private: { mpVisit: "home" } },
    });
    expect((await post()).status).toBe(409);
    h.items = taken({
      start: { dateTime: at(15) },
      end: { dateTime: at(16) },
      extendedProperties: { private: { mpPartySize: "2" } },
    });
    expect((await post()).status).toBe(409);
    expect(h.inserted).toEqual([]);
  });

  it("409s once the day has its one home visit, and books a second when two a day are allowed", async () => {
    const fetchMock = vi.mocked(fetch);
    h.items = [
      {
        id: "x",
        summary: "Bo - Mpillow Customisation (Home visit)",
        start: { dateTime: at(10) },
        end: { dateTime: at(13) },
        extendedProperties: { private: { mpVisit: "home" } },
      },
    ];
    expect((await post()).status).toBe(409);
    expect(h.inserted).toEqual([]);
    const asked = new URL(String(fetchMock.mock.calls.find(([, init]) => init?.method !== "POST")![0])).searchParams;
    expect(Date.parse(asked.get("timeMin")!)).toBeLessThanOrEqual(Date.parse(at(0)));
    expect(Date.parse(asked.get("timeMax")!)).toBeGreaterThanOrEqual(Date.parse(at(24)));

    h.stored.appointments_home_visits_per_day = "2";
    expect((await post()).status).toBe(200);
  });

  it("books the studio as before when visit is absent, and still needs a Location", async () => {
    const studio = { visit: undefined, home_address: undefined };
    expect((await post(studio)).status).toBe(400);
    expect((await post({ ...studio, location_id: "loc-1" })).status).toBe(200);
    expect(h.inserted[0]).toMatchObject({
      summary: "Ada Tan - Mpillow Customisation",
      location: "1 Road",
      end: { dateTime: at(15) },
      extendedProperties: { private: { mpLocationId: "loc-1", mpPartySize: "1" } },
    });
    expect(h.inserted[0]!.extendedProperties).not.toHaveProperty("private.mpVisit");
    expect(h.inserted[0]!.description).not.toContain("Home visit");
  });

  it("logs no address", async () => {
    const logs = (["error", "warn", "log", "info"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    await post();
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? new Response(`Invalid event: ${String(init.body)}`, { status: 500 })
        : Response.json({ items: [] }),
    );
    expect((await post()).status).toBe(502);
    expect(JSON.stringify(logs.map((l) => l.mock.calls))).not.toContain("Example Street");
    logs.forEach((l) => l.mockRestore());
  });
});
