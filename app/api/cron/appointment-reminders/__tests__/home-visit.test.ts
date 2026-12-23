import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sgtLocalToUtcMs } from "@/lib/appointments/slots";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  items: [] as Record<string, unknown>[],
  status: "pending",
  dayBefore: vi.fn(async () => "wamid.1"),
  morningOf: vi.fn(async (): Promise<string> => "wamid.2"),
  recordError: vi.fn(async () => undefined),
}));

vi.mock("@/lib/site-settings", () => ({
  getSiteSettings: async () => ({ appointments_whatsapp_enabled: "true", appointments_venue: "Mpillow Showroom, 1 Studio Rd" }),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/telegram/notify", () => ({ sendTelegram: vi.fn() }));
vi.mock("@/lib/appointments/google-auth", () => ({ getGoogleAccessToken: async () => "t" }));
vi.mock("@/lib/appointments/calendar-watch", () => ({ ensureCalendarWatch: async () => ({ status: "ok" }) }));
vi.mock("@/lib/appointments/contacts", () => ({ syncGuestContact: vi.fn() }));
vi.mock("@/lib/appointments/contacts-sweep", () => ({ sweepUpcomingContacts: async () => ({ ok: true }) }));
vi.mock("@/lib/appointments/phone", async (orig) => ({
  ...(await orig<typeof import("@/lib/appointments/phone")>()),
  isPhoneAllowed: () => true,
}));
vi.mock("@/lib/appointments/whatsapp", () => ({ sendDayBeforeTemplate: h.dayBefore, sendMorningOfTemplate: h.morningOf }));
vi.mock("@/lib/appointments/reminders-db", () => {
  const row = () => ({ guest_name: "Ada", phone: "+6591234567", status: h.status, starts_at: at(14) });
  return {
    getReminderByEventId: async () => row(),
    upsertPendingReminder: async () => row(),
    updateReminder: async () => true,
    listLiveUpcomingReminders: async () => [],
    recordReminderError: h.recordError,
  };
});

const { GET } = await import("../route");

const at = (hour: number, day = 6) => new Date(sgtLocalToUtcMs(2027, 1, day, hour)).toISOString();
const visit = (day: number, extra: Row = {}): Row => ({
  id: "ev-1",
  summary: "Ada Tan - Mpillow Customisation (Home visit)",
  location: "8 Example Lane, Singapore 560123",
  description: "Phone: +6591234567",
  attendees: [{ email: "ada@example.com", displayName: "Ada Tan" }],
  start: { dateTime: at(14, day) },
  end: { dateTime: at(16, day) },
  extendedProperties: { private: { mpVisit: "home" } },
  ...extra,
});
const run = () => GET(new Request("https://x.test/api/cron/appointment-reminders"));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(at(9)));
  h.status = "pending";
  for (const fn of [h.dayBefore, h.morningOf, h.recordError]) fn.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const min = Date.parse(new URL(url).searchParams.get("timeMin")!);
      const max = Date.parse(new URL(url).searchParams.get("timeMax")!);
      const start = (ev: Row) => Date.parse((ev.start as { dateTime: string }).dateTime);
      return Response.json({ items: h.items.filter((ev) => start(ev) >= min && start(ev) < max) });
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("reminders for a home visit", () => {
  it("names the day-before visit a home customisation", async () => {
    h.items = [visit(7)];
    expect(await (await run()).json()).toMatchObject({ reminded: 1, errors: [] });
    expect(h.dayBefore).toHaveBeenCalledWith("+6591234567", expect.objectContaining({ typeLabel: "home customisation" }));
  });

  it.each(["pending", "rescheduled"])("sends Meta only \"your home\" on the morning (%s), with no address or showroom", async (status) => {
    h.status = status;
    h.items = [visit(6)];
    expect(await (await run()).json()).toMatchObject({ morning: 1, errors: [] });
    expect(h.morningOf).toHaveBeenCalledWith("+6591234567", expect.objectContaining({ venue: "your home" }));
    expect(JSON.stringify(h.morningOf.mock.calls)).not.toMatch(/Example Lane|Showroom/);
  });

  it("never falls back to the showroom when the event has lost its address", async () => {
    h.items = [visit(6, { location: undefined })];
    await run();
    expect(h.morningOf).toHaveBeenCalledWith("+6591234567", expect.objectContaining({ venue: "your home" }));
  });

  it("leaves a studio visit's label and venue as they were", async () => {
    const studio = { summary: "Ada Tan - Mpillow Customisation", location: undefined, extendedProperties: undefined };
    h.items = [visit(6, { ...studio, id: "a" }), visit(7, { ...studio, id: "b" })];
    await run();
    expect(h.dayBefore).toHaveBeenCalledWith("+6591234567", expect.objectContaining({ typeLabel: "Customisation" }));
    expect(h.morningOf).toHaveBeenCalledWith("+6591234567", expect.objectContaining({ venue: "Mpillow Showroom, 1 Studio Rd" }));
  });
});
