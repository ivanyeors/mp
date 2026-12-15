import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  booking: null as Row | null,
  feeOrder: null as Row | null,
  refundPayment: vi.fn(async () => ({ id: "re_1", status: "succeeded", amount: 3000 })),
  intentPaymentMethodType: vi.fn(async () => "card"),
  send: vi.fn(async () => {}),
  sendTelegram: vi.fn(async () => {}),
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn().mockResolvedValue(null),
  getAdminContext: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: vi.fn(async () => {}) }));
vi.mock("@/lib/appointments/calendar", () => ({
  deleteEvent: vi.fn(async () => {}),
  getEventTiming: vi.fn(async () => null),
}));
vi.mock("@/lib/appointments/cancel", () => ({ cancelAppointment: vi.fn(async () => ({ kind: "not_live" })) }));
vi.mock("@/lib/appointments/reminders-db", () => ({ getReminderByEventId: vi.fn(async () => null) }));
vi.mock("@/lib/appointments/settings", () => ({ APPOINTMENT_SETTING_KEYS: [], parseAppointmentSettings: () => ({}) }));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: vi.fn(async () => ({})) }));
vi.mock("@/lib/ecommerce/orders", () => ({ addOrderTimelineEvent: vi.fn(async () => {}) }));
vi.mock("@/lib/stripe/refunds", () => ({
  refundPayment: h.refundPayment,
  intentPaymentMethodType: h.intentPaymentMethodType,
}));
vi.mock("@/lib/telegram/notify", () => ({ sendTelegram: h.sendTelegram }));
vi.mock("@/lib/email", () => ({ getEmailTransport: () => ({ send: h.send }) }));
vi.mock("@/lib/email/transport", () => ({ getDefaultFromAddress: () => "hello@example.com" }));
vi.mock("@/lib/email/copy-store", () => ({ loadEmailCopy: vi.fn(async () => ({})) }));
vi.mock("@/lib/email/readjustment", () => ({
  READJUSTMENT_CANCELLED_EMAIL_COPY: {},
  renderReadjustmentCancelledEmail: () => ({ subject: "s", html: "h", text: "t" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      let op = "select";
      let payload: Row = {};
      const filters: Row = {};
      const b = {
        select: () => b,
        update: (p: Row) => ((op = "update"), (payload = p), b),
        eq: (col: string, val: unknown) => ((filters[col] = val), b),
        maybeSingle: async () => ({
          data:
            table === "readjustment_bookings"
              ? h.booking && { ...h.booking }
              : table === "orders"
                ? h.feeOrder && { ...h.feeOrder }
                : null,
          error: null,
        }),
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

const booking = (extra: Row = {}): Row => ({
  id: ID,
  customer_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  status: "booked",
  complimentary: false,
  fee_amount: "30.00",
  fee_order_id: null,
  start_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  guest_name: "Ada",
  product_label: "Basic Mpillow · Size S",
  calendar_event_id: "ev-1",
  order_item_id: null,
  email: "ada@example.com",
  location_name: "Mpillow Studio",
  ...extra,
});

const cancel = () =>
  POST(new Request("http://x.test", { method: "POST", body: JSON.stringify({ action: "cancel" }) }), {
    params: Promise.resolve({ id: ID }),
  });

beforeEach(() => {
  h.refundPayment.mockClear();
  h.intentPaymentMethodType.mockClear();
  h.send.mockClear();
  h.sendTelegram.mockClear();
  h.feeOrder = null;
});

describe("Staff cancel of a re-adjustment with the fee due at the visit", () => {
  it("cancels it with no Stripe refund, no refund email and no refund alert", async () => {
    h.booking = booking();
    const res = await cancel();
    expect(res.status).toBe(200);
    expect(h.booking.status).toBe("cancelled");
    expect(h.intentPaymentMethodType).not.toHaveBeenCalled();
    expect(h.refundPayment).not.toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.sendTelegram).not.toHaveBeenCalled();
  });

  it("still refunds a fee paid online, and emails the customer about it", async () => {
    const orderId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    h.booking = booking({ fee_order_id: orderId });
    h.feeOrder = {
      id: orderId,
      order_number: 2001,
      status: "confirmed",
      payment_reference: "pi_1",
      currency: "sgd",
      total: 30,
      amount_captured: 30,
      amount_refunded: 0,
    };
    const res = await cancel();
    expect(res.status).toBe(200);
    expect(h.refundPayment).toHaveBeenCalledTimes(1);
    expect(h.send).toHaveBeenCalledTimes(1);
  });
});
