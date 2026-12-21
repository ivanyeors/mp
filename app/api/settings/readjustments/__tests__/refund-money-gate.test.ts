import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const ID = "bbbbbbbb-bbbb-4bbb-8bbb-0000000012c1";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
  refund: vi.fn(async () => ({ kind: "refunded" })),
  cancelAppointment: vi.fn(async () => ({ kind: "not_live" })),
  deleteEvent: vi.fn(async () => undefined),
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: vi.fn(async () => undefined) }));
vi.mock("@/lib/appointments/calendar", () => ({
  deleteEvent: h.deleteEvent,
  getEventTiming: vi.fn(async () => ({ startsAt: "2026-12-30T02:00:00.000Z", updatedAt: null })),
}));
vi.mock("@/lib/appointments/cancel", () => ({ cancelAppointment: h.cancelAppointment }));
vi.mock("@/lib/appointments/reminders-db", () => ({ getReminderByEventId: vi.fn(async () => ({ calendar_event_id: "ev-1" })) }));
vi.mock("@/lib/appointments/settings", () => ({ APPOINTMENT_SETTING_KEYS: [], parseAppointmentSettings: () => ({}) }));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: vi.fn(async () => ({})) }));
vi.mock("@/lib/ecommerce/orders", () => ({ addOrderTimelineEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/points/activity", () => ({ grantVisitAttended: vi.fn(async () => undefined) }));
vi.mock("@/lib/readjustment/refund", () => ({ refundCancelledReadjustment: h.refund }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const { POST } = await import("@/app/api/settings/readjustments/[id]/route");

const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const member = (id: string, roleId: string) => ({ id, email: `${id}@x.test`, role_id: roleId, is_active: true, auth_user_id: `auth-${id}` });
const role = (id: string, permissions: string[]) => ({ id, key: id, name: id, is_system: false, grants_all: false, permissions });
const act = (action: string) =>
  POST(new Request("https://x.test", { method: "POST", body: JSON.stringify({ action }) }), { params: Promise.resolve({ id: ID }) });

const PAID = {
  id: ID,
  status: "booked",
  complimentary: false,
  fee_order_id: "fee-order-1",
  fee_amount: 40,
  start_at: "2026-12-30T02:00:00.000Z",
  end_at: "2026-12-30T03:00:00.000Z",
  guest_name: "Ada",
  product_label: "Basic Mpillow · Size S",
  calendar_event_id: "ev-1",
  order_item_id: null,
  email: "ada@example.com",
  location_name: "Mpillow Studio",
};
const booking = () => h.db.readjustment_bookings[0]!;

const seed = (row: Record<string, unknown>) => {
  h.db = {
    admin_roles: [
      role("r-view", ["appointments"]),
      role("r-appointments", ["appointments", "appointments-edit"]),
    ],
    admin_users: [member("viewer", "r-view"), member("scheduler", "r-appointments")],
    readjustment_bookings: [{ ...row }],
    orders: [{ id: "fee-order-1", order_number: "MP-FEE-1", status: "confirmed" }],
  };
};

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  vi.clearAllMocks();
  seed(PAID);
});

describe("Cancelling a paid re-adjustment visit stays with Appointments Edit", () => {
  it.each([["booked"], ["needs_reschedule"]])(
    "lets a day-one Appointments role [appointments, appointments-edit] cancel a paid %s visit, its fee refunded as before",
    async (status) => {
      seed({ ...PAID, status });
      signIn("scheduler");
      expect((await act("cancel")).status).toBe(200);
      expect(booking().status).toBe("cancelled");
      expect(h.deleteEvent).toHaveBeenCalledWith("ev-1");
      expect(h.refund).toHaveBeenCalledTimes(1);
      expect(h.refund).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: ID, complimentary: false, fee_order_id: "fee-order-1", start_at: PAID.start_at }),
        status,
        "staff",
      );
    },
  );

  it("answers 403 to Appointments without Edit, before anything changes", async () => {
    signIn("viewer");
    expect((await act("cancel")).status).toBe(403);
    expect(h.deleteEvent).not.toHaveBeenCalled();
    expect(h.cancelAppointment).not.toHaveBeenCalled();
    expect(h.refund).not.toHaveBeenCalled();
    expect(booking().status).toBe("booked");
  });
});
