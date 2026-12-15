import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const m = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  sendText: vi.fn(),
  sendVisitDayCancelQuestion: vi.fn(),
  cancelAppointment: vi.fn(),
  getOpenReminderByPhone: vi.fn(),
  getEventTiming: vi.fn(),
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin: fake } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fake(m.db) };
});
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: () => Promise.resolve({}) }));
vi.mock("@/lib/stripe/refunds", () => ({ refundPayment: vi.fn(), intentPaymentMethodType: vi.fn() }));
vi.mock("@/lib/telegram/notify", () => ({ sendTelegram: vi.fn() }));
vi.mock("@/lib/appointments/book-slot", () => ({ hasRoomFor: vi.fn(), loadOccupancy: vi.fn() }));
vi.mock("@/lib/appointments/calendar", () => ({
  getGuestBooking: vi.fn(),
  patchEventTimes: vi.fn(),
  getEventTiming: m.getEventTiming,
}));
vi.mock("@/lib/appointments/cancel", () => ({ cancelAppointment: m.cancelAppointment }));
vi.mock("@/lib/appointments/reminders-db", () => ({
  claimAutoReply: async () => true,
  claimInboundMessage: async () => true,
  getOpenReminderByPhone: m.getOpenReminderByPhone,
  recordDeliveryFailure: async () => 0,
  recordInboundOutcome: async () => undefined,
  updateReminder: vi.fn(),
}));
vi.mock("@/lib/appointments/whatsapp", async (orig) => {
  const real = await orig<typeof import("@/lib/appointments/whatsapp")>();
  return {
    ...real,
    sendText: m.sendText,
    sendSlotList: vi.fn(),
    sendVisitDayCancelQuestion: m.sendVisitDayCancelQuestion,
  };
});
vi.mock("@/lib/whatsapp/aftercare-notify", () => ({
  latestAftercareSentAt: async () => null,
  recordAftercareDeliveryFailure: async () => 0,
}));

const { POST } = await import("../route");

const PHONE = "+6591234567";
const EVENT = "evt-fee-due";
const VISIT = "2026-11-25T06:00:00.000Z";
const VISIT_DAY_MORNING = new Date("2026-11-25T01:00:00.000Z");

const reminder = {
  id: "r1",
  calendar_event_id: EVENT,
  phone: PHONE,
  guest_name: "Ana",
  appointment_type: "readjustment",
  starts_at: VISIT,
  status: "confirmed",
  offered_slots: null,
  last_outbound_at: "2026-11-24T01:00:00Z",
};

const booking = (extra: Record<string, unknown> = {}) => ({
  id: "bk-1",
  calendar_event_id: EVENT,
  status: "booked",
  complimentary: false,
  fee_amount: 30,
  fee_order_id: null,
  start_at: VISIT,
  ...extra,
});

const paidOrder = {
  id: "ord-1",
  order_number: "1077",
  status: "confirmed",
  payment_reference: "pi_123",
  currency: "sgd",
  total: 30,
  amount_captured: 30,
  amount_refunded: 0,
};

const cancelMessage = () =>
  new Request("https://x.test/api/webhooks/whatsapp", {
    method: "POST",
    body: JSON.stringify({
      entry: [{ changes: [{ value: { messages: [{ id: "wamid.1", from: "6591234567", type: "text", text: { body: "cancel" } }] } }] }],
    }),
  });

beforeEach(() => {
  delete process.env.WHATSAPP_APP_SECRET;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(VISIT_DAY_MORNING);
  for (const fn of [m.sendText, m.sendVisitDayCancelQuestion, m.cancelAppointment, m.getOpenReminderByPhone, m.getEventTiming]) {
    fn.mockReset();
  }
  m.sendText.mockResolvedValue("wamid.out");
  m.sendVisitDayCancelQuestion.mockResolvedValue("wamid.out");
  m.cancelAppointment.mockResolvedValue({ kind: "cancelled" });
  m.getOpenReminderByPhone.mockResolvedValue(reminder);
  m.getEventTiming.mockResolvedValue({ startsAt: VISIT, updatedAt: null });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a customer cancelling a fee-due re-adjustment on the visit day (fee paid in person, nothing paid online)", () => {
  it("gets no refund warning, and the booking is cancelled at once with no refund-time line", async () => {
    m.db = { readjustment_bookings: [booking()], orders: [] } satisfies FakeDb;
    await POST(cancelMessage());
    expect(m.sendVisitDayCancelQuestion).not.toHaveBeenCalled();
    expect(m.cancelAppointment).toHaveBeenCalledTimes(1);
    expect(m.cancelAppointment).toHaveBeenCalledWith(
      reminder,
      expect.anything(),
      expect.objectContaining({ cause: "guest", mentionRefundTime: false }),
    );
  });

  it("still warns a customer whose visit was paid online before the change", async () => {
    m.db = { readjustment_bookings: [booking({ fee_order_id: "ord-1" })], orders: [paidOrder] } satisfies FakeDb;
    await POST(cancelMessage());
    expect(m.cancelAppointment).not.toHaveBeenCalled();
    expect(m.sendVisitDayCancelQuestion).toHaveBeenCalledWith(PHONE, EVENT, VISIT, {
      amount: 30,
      currency: "SGD",
      orderNumber: "1077",
    });
  });
});
