import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  booking: null as Row | null,
  rpc: vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>(async () => ({
    data: 50,
    error: null,
  })),
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn().mockResolvedValue(null),
  getAdminContext: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: vi.fn(async () => {}) }));
vi.mock("@/lib/appointments/calendar", () => ({ deleteEvent: vi.fn(async () => {}), getEventTiming: vi.fn(async () => null) }));
vi.mock("@/lib/appointments/cancel", () => ({ cancelAppointment: vi.fn() }));
vi.mock("@/lib/appointments/reminders-db", () => ({ getReminderByEventId: vi.fn(async () => null) }));
vi.mock("@/lib/appointments/settings", () => ({ APPOINTMENT_SETTING_KEYS: [], parseAppointmentSettings: () => ({}) }));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: vi.fn(async () => ({})) }));
vi.mock("@/lib/ecommerce/orders", () => ({ addOrderTimelineEvent: vi.fn(async () => {}) }));
vi.mock("@/lib/readjustment/refund", () => ({ refundCancelledReadjustment: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    rpc: h.rpc,
    from: (table: string) => {
      let op = "select";
      let payload: Row = {};
      const filters: Row = {};
      const b = {
        select: () => b,
        update: (p: Row) => ((op = "update"), (payload = p), b),
        eq: (col: string, val: unknown) => ((filters[col] = val), b),
        maybeSingle: async () => ({ data: table === "readjustment_bookings" ? h.booking && { ...h.booking } : null, error: null }),
        then: (resolve: (v: unknown) => unknown) => {
          let data: unknown = null;
          if (op === "update" && table === "readjustment_bookings" && h.booking) {
            const matches = h.booking.status === filters.status;
            if (matches) Object.assign(h.booking, payload);
            data = matches ? [{ id: h.booking.id }] : [];
          }
          return Promise.resolve({ data, error: null }).then(resolve);
        },
      };
      return b;
    },
  }),
}));

const { POST } = await import("@/app/api/settings/readjustments/[id]/route");

const ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const booking = (status: string): Row => ({
  id: ID,
  customer_id: "cccccccc-0000-4000-8000-000000000001",
  status,
  complimentary: true,
  fee_order_id: null,
  start_at: "2026-11-25T02:00:00.000Z",
  guest_name: "Ada",
  product_label: "Basic Mpillow · Size S",
  calendar_event_id: null,
  order_item_id: null,
});

const act = (action: string) =>
  POST(new Request("http://x.test", { method: "POST", body: JSON.stringify({ action }) }), { params: Promise.resolve({ id: ID }) });

beforeEach(() => {
  h.rpc.mockClear();
  h.rpc.mockImplementation(async () => ({ data: 50, error: null }));
});

describe("Staff's Attended on a re-adjustment visit", () => {
  it("pays the visit through grant_visit_attended with the booking id", async () => {
    h.booking = booking("booked");
    const res = await act("attended");
    expect(res.status).toBe(200);
    expect(h.booking.status).toBe("attended");
    expect(h.rpc.mock.calls).toEqual([["grant_visit_attended", { p_booking_id: ID }]]);
  });

  it("keeps the booking attended when the payment fails", async () => {
    h.booking = booking("no_show");
    h.rpc.mockImplementation(async () => ({ data: null, error: { message: "boom" } }));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await act("attended");
    expect(res.status).toBe(200);
    expect(h.booking.status).toBe("attended");
    expect(error).toHaveBeenCalledWith("[points] grant_visit_attended failed", "boom");
    error.mockRestore();
  });

  it("pays nothing for any other action", async () => {
    h.booking = booking("booked");
    expect((await act("no_show")).status).toBe(200);
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
