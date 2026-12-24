import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sgtLocalToUtcMs, type SlotOffer } from "@/lib/appointments/slots";

type Row = Record<string, unknown>;

const m = vi.hoisted(() => ({
  settings: {} as Record<string, string>,
  event: {} as Record<string, unknown>,
  others: [] as Record<string, unknown>[],
  patched: [] as Record<string, unknown>[],
  deleted: [] as string[],
  status: "reminded",
  sendText: vi.fn(async () => "wamid.out"),
  sendSlotList: vi.fn(async (...sent: [string, unknown[]]) => `wamid.${sent[1].length}`),
  updateReminder: vi.fn(async () => true),
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin: fake } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fake({ readjustment_bookings: [], orders: [] }) };
});
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => m.settings }));
vi.mock("@/lib/telegram/notify", () => ({ sendTelegram: vi.fn() }));
vi.mock("@/lib/appointments/google-auth", () => ({ getGoogleAccessToken: async () => "t" }));
vi.mock("@/lib/appointments/phone", async (orig) => ({
  ...(await orig<typeof import("@/lib/appointments/phone")>()),
  isPhoneAllowed: () => false,
}));
vi.mock("@/lib/appointments/reminders-db", () => ({
  claimAutoReply: async () => true,
  claimInboundMessage: async () => true,
  getOpenReminderByPhone: async () => ({
    calendar_event_id: "ev-home",
    phone: "+6591234567",
    guest_name: "Ada",
    appointment_type: "customisation",
    starts_at: at(8, 10),
    status: m.status,
  }),
  getReminderByEventId: vi.fn(),
  lastInboundAt: vi.fn(),
  recordDeliveryFailure: async () => 0,
  recordInboundOutcome: async () => undefined,
  updateReminder: m.updateReminder,
}));
vi.mock("@/lib/appointments/whatsapp", async (orig) => ({
  ...(await orig<typeof import("@/lib/appointments/whatsapp")>()),
  sendText: m.sendText,
  sendSlotList: m.sendSlotList,
}));
vi.mock("@/lib/whatsapp/aftercare-notify", () => ({
  latestAftercareSentAt: async () => null,
  recordAftercareDeliveryFailure: async () => 0,
}));

const { POST } = await import("../route");

const at = (day: number, hour: number, minute = 0) => new Date(sgtLocalToUtcMs(2027, 1, day, hour, minute)).toISOString();
const event = (id: string, startIso: string, endIso: string, priv: Row, extra: Row = {}): Row => ({
  id,
  summary: "Ada Tan - Mpillow Customisation",
  start: { dateTime: startIso },
  end: { dateTime: endIso },
  extendedProperties: { private: priv },
  ...extra,
});

const send = (message: Row) =>
  POST(
    new Request("https://x.test/api/webhooks/whatsapp", {
      method: "POST",
      body: JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ id: "wamid.1", from: "6591234567", ...message }] } }] }] }),
    }),
  );
const say = (body: string) => send({ type: "text", text: { body } });
const pick = (startIso: string) =>
  send({ type: "interactive", interactive: { type: "list_reply", list_reply: { id: `slot_${startIso}`, title: "x" } } });
const offered = () => (m.sendSlotList.mock.calls[0]?.[1] ?? []) as SlotOffer[];
const minutes = (s: SlotOffer) => (Date.parse(s.endIso) - Date.parse(s.startIso)) / 60_000;

beforeEach(() => {
  delete process.env.WHATSAPP_APP_SECRET;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(at(5, 9)));
  m.settings = {
    appointments_whatsapp_enabled: "true",
    appointments_home_visits_enabled: "true",
    appointments_home_visit_lead_days: "2",
    appointments_slot_offer_count: "10",
  };
  m.event = event("ev-home", at(8, 10), at(8, 12), { mpVisit: "home", mpPartySize: "2" }, {
    summary: "Ada Tan - Mpillow Customisation (Home visit)",
    location: "8 Example Lane, Singapore 560123",
  });
  m.others = [];
  m.patched = [];
  m.deleted = [];
  m.status = "reminded";
  for (const fn of [m.sendText, m.sendSlotList, m.updateReminder]) fn.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") m.patched.push(JSON.parse(String(init.body)) as Row);
      if (init?.method === "DELETE") m.deleted.push(url);
      return Response.json(new URL(url).pathname.endsWith("/events") ? { items: [m.event, ...m.others] } : m.event);
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a home visit rescheduled by WhatsApp", () => {
  it("is offered home visit times of its own length, after the notice days, clear of other bookings", async () => {
    m.others = [event("s", at(7, 14), at(7, 15), { mpPartySize: "2" })];
    await say("Reschedule");
    expect(offered().map(minutes)).toEqual(Array(offered().length).fill(120));
    expect(offered().map((s) => s.startIso).slice(0, 5)).toEqual([at(7, 10), at(7, 11), at(7, 16), at(7, 17), at(8, 10)]);
  });

  it("is still offered times, and moves, while home visits are switched off", async () => {
    m.settings.appointments_home_visits_enabled = "false";
    await say("Reschedule");
    expect(offered()[0]?.startIso).toBe(at(7, 10));
    m.status = "offering_slots";
    await pick(at(7, 14));
    expect(m.patched).toHaveLength(1);
  });

  it("moves the start and end only, so its length, address and marker stay", async () => {
    m.status = "offering_slots";
    await pick(at(7, 14));
    expect(m.patched).toEqual([
      {
        start: { dateTime: at(7, 14), timeZone: "Asia/Singapore" },
        end: { dateTime: at(7, 16), timeZone: "Asia/Singapore" },
      },
    ]);
    expect(m.updateReminder).toHaveBeenCalledWith(
      "ev-home",
      expect.objectContaining({ status: "rescheduled", starts_at: at(7, 14) }),
      "offering_slots",
    );
  });

  it("refuses a listed time that has since fallen inside the notice days or been taken", async () => {
    m.status = "offering_slots";
    await pick(at(6, 14));
    m.others = [event("h2", at(7, 15), at(7, 17), { mpVisit: "home" })];
    await pick(at(7, 14));
    expect(m.patched).toEqual([]);
    expect(m.sendText).toHaveBeenCalledTimes(2);
    expect(m.sendText).toHaveBeenLastCalledWith("+6591234567", expect.stringContaining("just taken"));
  });

  it("cancels through the usual path: the event is deleted and the reminder closed", async () => {
    await say("cancel appointment");
    expect(m.deleted).toHaveLength(1);
    expect(m.deleted[0]).toContain("/events/ev-home");
    expect(m.updateReminder).toHaveBeenCalledWith("ev-home", { status: "cancelled", offered_slots: null }, "reminded");
  });
});

describe("a studio visit rescheduled by WhatsApp", () => {
  it("is offered studio times as before: tomorrow, in studio slots", async () => {
    m.event = event("ev-home", at(8, 10), at(8, 11), { mpLocationId: "loc-1", mpPartySize: "2" });
    await say("Reschedule");
    expect(offered()[0]?.startIso).toBe(at(5, 10));
    expect(offered().map(minutes)).toEqual(Array(offered().length).fill(60));
  });
});
