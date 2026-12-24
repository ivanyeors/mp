import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  log: [] as string[],
  mark: vi.fn(),
  deleteEvent: vi.fn(),
  timing: vi.fn(),
  updateReminder: vi.fn(async () => true),
  telegram: vi.fn(async () => "sent"),
  allowed: false,
  sendCancel: vi.fn(async () => "wamid.out"),
  noteFee: vi.fn(async () => false),
}));

vi.mock("@/lib/readjustment/lifecycle", () => ({ markReadjustmentCancelledByEvent: h.mark }));
vi.mock("@/lib/appointments/calendar", () => ({ deleteEvent: h.deleteEvent, getEventTiming: h.timing }));
vi.mock("@/lib/appointments/phone", () => ({ isPhoneAllowed: () => h.allowed }));
vi.mock("@/lib/appointments/reminders-db", () => ({
  getReminderByEventId: vi.fn(),
  lastInboundAt: vi.fn(),
  updateReminder: h.updateReminder,
}));
vi.mock("@/lib/appointments/remind", () => ({ sendOrRecord: async (_id: string, send: () => unknown) => send() }));
vi.mock("@/lib/telegram/notify", () => ({ sendTelegram: h.telegram }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => "admin" }));
vi.mock("@/lib/appointments/home-visit-payment", () => ({ notePaidHomeVisitCancelled: h.noteFee }));
vi.mock("@/lib/appointments/whatsapp", () => ({ sendCancelMessage: h.sendCancel, withinServiceWindow: () => true }));

const { cancelAppointment } = await import("@/lib/appointments/cancel");

const NOW = new Date("2026-11-24T03:00:00.000Z");
const BOOKED = "2026-11-25T02:00:00.000Z";

const row = (extra: Record<string, unknown> = {}) =>
  ({
    calendar_event_id: "ev-1",
    phone: "+6591234567",
    guest_name: "Ada",
    appointment_type: "readjustment",
    starts_at: BOOKED,
    status: "pending",
    offered_slots: null,
    ...extra,
  }) as never;

const settings = { whatsappEnabled: false } as never;

beforeEach(() => {
  h.log.length = 0;
  h.mark.mockReset();
  h.mark.mockImplementation(async () => (h.log.push("mark"), 1));
  h.deleteEvent.mockReset();
  h.deleteEvent.mockImplementation(async () => void h.log.push("delete"));
  h.timing.mockReset();
  h.timing.mockResolvedValue({ startsAt: BOOKED, updatedAt: "2026-11-24T01:00:00.000Z" });
  h.updateReminder.mockClear();
  h.telegram.mockClear();
  h.allowed = false;
  h.sendCancel.mockClear();
  h.noteFee.mockReset();
  h.noteFee.mockResolvedValue(false);
});

describe("cancelAppointment and the re-adjustment refund", () => {
  it("counts a WhatsApp cancel and a declined invite as the customer's, and a removed event as Staff's", async () => {
    await cancelAppointment(row(), settings, { cause: "guest", now: NOW });
    await cancelAppointment(row(), settings, { cause: "declined", now: NOW });
    await cancelAppointment(row(), settings, { cause: "removed", now: NOW });
    expect(h.mark.mock.calls.map((c) => c[1])).toEqual(["customer", "customer", "staff"]);
  });

  it("cancels the booking before deleting the event, so a calendar push can't claim it as a Staff cancel", async () => {
    await cancelAppointment(row(), settings, { cause: "guest", now: NOW });
    expect(h.log).toEqual(["mark", "delete"]);
  });

  it("leaves the event and the reminder alone when the booking can't be cancelled, so it is retried", async () => {
    h.mark.mockRejectedValue(new Error("connection reset"));
    await expect(cancelAppointment(row(), settings, { cause: "guest", now: NOW })).rejects.toThrow("connection reset");
    expect(h.deleteEvent).not.toHaveBeenCalled();
    expect(h.updateReminder).not.toHaveBeenCalled();
  });

  it("uses the event's live start, so a visit Staff moved later can still be cancelled and refunded", async () => {
    h.timing.mockResolvedValue({ startsAt: "2026-11-28T02:00:00.000Z", updatedAt: null });
    const afterBookedTime = new Date("2026-11-26T03:00:00.000Z");
    const out = await cancelAppointment(row(), settings, { cause: "guest", now: afterBookedTime });
    expect(out.kind).toBe("cancelled");
    expect(h.mark.mock.calls[0][2]).toMatchObject({ startsAt: "2026-11-28T02:00:00.000Z" });
  });

  it("dates a declined invite by the event's last update, and a WhatsApp cancel by now", async () => {
    await cancelAppointment(row(), settings, { cause: "declined", now: NOW });
    expect(h.mark.mock.calls[0][2].cancelledAt).toEqual(new Date("2026-11-24T01:00:00.000Z"));
    await cancelAppointment(row(), settings, { cause: "guest", now: NOW });
    expect(h.mark.mock.calls[1][2].cancelledAt).toEqual(NOW);
  });

  it("falls back to the stored time when Google can't be read", async () => {
    h.timing.mockRejectedValue(new Error("google down"));
    await cancelAppointment(row(), settings, { cause: "declined", now: NOW });
    expect(h.mark.mock.calls[0][2]).toMatchObject({ startsAt: BOOKED, cancelledAt: NOW });
  });

  it("finishes a refunded re-adjustment cancel when Google can't delete the event, and tells Staff", async () => {
    h.deleteEvent.mockRejectedValue(new Error("events.delete failed (500)"));
    const out = await cancelAppointment(row(), settings, { cause: "guest", now: NOW });
    expect(out.kind).toBe("cancelled");
    expect(h.updateReminder).toHaveBeenCalledWith("ev-1", { status: "cancelled", offered_slots: null }, "pending");
    expect(String(h.telegram.mock.calls[0])).toContain("couldn't be removed");
  });

  it("still fails a cancel with no re-adjustment behind it when Google can't delete the event", async () => {
    h.mark.mockResolvedValue(0);
    h.deleteEvent.mockRejectedValue(new Error("events.delete failed (500)"));
    await expect(cancelAppointment(row(), settings, { cause: "guest", now: NOW })).rejects.toThrow("500");
    expect(h.updateReminder).not.toHaveBeenCalled();
  });

  it("passes the refund-time line through to the customer's cancel message only when asked", async () => {
    h.allowed = true;
    const on = { whatsappEnabled: true } as never;
    await cancelAppointment(row(), on, { cause: "guest", within24h: true, now: NOW, mentionRefundTime: true });
    await cancelAppointment(row(), on, { cause: "guest", within24h: true, now: NOW });
    expect(h.sendCancel.mock.calls.map((c) => (c as unknown[])[1])).toMatchObject([
      { mentionRefundTime: true },
      { mentionRefundTime: undefined },
    ]);
  });
});

describe("cancelling a home visit", () => {
  const visit = () => row({ appointment_type: "customisation", status: "reminded" });
  const on = { whatsappEnabled: true, customisationBookingUrl: "https://x.test/appointments" } as never;

  beforeEach(() => {
    h.allowed = true;
    h.mark.mockResolvedValue(0);
  });

  it.each(["guest", "declined"] as const)("%s: deletes the event and sends the usual message", async (cause) => {
    expect(await cancelAppointment(visit(), on, { cause, within24h: true, now: NOW })).toEqual({ kind: "cancelled", messaged: true });
    expect(h.deleteEvent).toHaveBeenCalledWith("ev-1");
    expect(h.updateReminder).toHaveBeenCalledWith("ev-1", { status: "cancelled", offered_slots: null }, "reminded");
    expect(h.sendCancel).toHaveBeenCalledWith(
      "+6591234567",
      { guestName: "Ada", typeLabel: "Customisation", startsAt: BOOKED, bookingUrl: "https://x.test/appointments", mentionRefundTime: undefined },
      { within24h: true },
    );
  });

  it("already deleted by Staff: cancels the reminder without deleting again", async () => {
    expect((await cancelAppointment(visit(), on, { cause: "removed", within24h: true, now: NOW })).kind).toBe("cancelled");
    expect(h.deleteEvent).not.toHaveBeenCalled();
  });

  it("tells the order when a visit is cancelled, and says who cancelled it", async () => {
    await cancelAppointment(visit(), on, { cause: "guest", within24h: true, now: NOW });
    expect(h.noteFee).toHaveBeenLastCalledWith("admin", "ev-1", "customer", BOOKED);
    await cancelAppointment(visit(), on, { cause: "removed", within24h: true, now: NOW });
    expect(h.noteFee).toHaveBeenLastCalledWith("admin", "ev-1", "staff", BOOKED);
  });

  it("still cancels the visit when the order can't be told, and tells Staff to look", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    h.noteFee.mockRejectedValue(new Error("down"));
    h.telegram.mockClear();
    expect((await cancelAppointment(visit(), on, { cause: "guest", within24h: true, now: NOW })).kind).toBe("cancelled");
    expect(h.telegram).toHaveBeenCalledWith(expect.stringContaining("could not be checked for a paid home visit fee"));
    quiet.mockRestore();
  });
});
