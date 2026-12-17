import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: {} as Record<string, Array<Record<string, unknown>>> }));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});
vi.mock("@/lib/locations", () => ({ getLocations: async () => [] }));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));

const { listMpConfigResponses } = await import("@/lib/results/admin/responses-list");

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const ahead = (days: number) => new Date(Date.now() + days * DAY).toISOString();

function result(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    status: "assigned",
    source: "online_purchase",
    order_id: null,
    paired_build_id: null,
    customer_email: `${id}@x.test`,
    payment_intent_id: `pi_${id}`,
    topup_paid_at: null,
    created_at: ago(2),
    updated_at: ago(0),
    card_authorized_at: null,
    assigned_at: ago(1.5),
    payment_reminder_count: 1,
    payment_reminder_last_at: ago(0.5),
    last_day_reminder_at: null,
    ...extra,
  };
}

beforeEach(() => {
  h.db = {
    mp_config_responses: [
      result("held-pay"),
      result("companion", { paired_build_id: "held-pay" }),
      result("noemail", { customer_email: null }),
      result("captured", { status: "captured" }),
      result("link", { status: "awaiting_payment", order_id: "o-link", payment_intent_id: null }),
      result("instore", { status: "awaiting_payment", order_id: "o-instore", payment_intent_id: null }),
    ],
    orders: [
      { id: "o-link", order_number: "MP-1", status: "pending", paid_at: null, email: "link@x.test" },
      { id: "o-instore", order_number: "MP-2", status: "pending", paid_at: null, email: "instore@x.test" },
    ],
    order_payment_links: [
      {
        order_id: "o-link",
        expires_at: ahead(0.5),
        last_sent_at: ago(6.5),
        send_count: 1,
        payment_reminder_count: 2,
        payment_reminder_last_at: ago(2),
        last_day_reminder_at: null,
      },
      {
        order_id: "o-instore",
        expires_at: ahead(6),
        last_sent_at: null,
        send_count: 0,
        payment_reminder_count: 0,
        payment_reminder_last_at: null,
        last_day_reminder_at: null,
      },
    ],
  };
});

const reminders = async () => {
  const res = await listMpConfigResponses();
  if (res.status !== 200) throw new Error(String(res.status));
  return Object.fromEntries(res.body.rows.map((r) => [r.id, r.reminders]));
};

describe("the Results list carries each row's reminders", () => {
  it("an assigned Result: count, cap, last sent and next due", async () => {
    const r = await reminders();
    expect(r["held-pay"]).toEqual({
      via: "payment_reminder",
      canRemind: true,
      sent: 1,
      max: 3,
      lastSentAt: expect.any(String),
      lastDaySentAt: null,
      nextDueAt: expect.any(String),
      nextIsLastDay: false,
    });
    expect(Date.parse(r["held-pay"]!.nextDueAt!) - Date.parse(r["held-pay"]!.lastSentAt!)).toBe(3 * DAY);
  });

  it("the Mbolster of a Paired build shows its Mpillow's reminders", async () => {
    const r = await reminders();
    expect(r.companion).toEqual(r["held-pay"]);
  });

  it("a Result with no email cannot be reminded", async () => {
    expect((await reminders()).noemail).toMatchObject({ canRemind: false, nextDueAt: null });
  });

  it("a Result awaiting its Payment link reads the link's reminders, its last day next", async () => {
    expect((await reminders()).link).toMatchObject({
      via: "payment_link_reminder",
      canRemind: true,
      sent: 2,
      nextIsLastDay: true,
    });
  });

  it("a link renewed by a resend whose email failed is next due 3 days after the renewal", async () => {
    const renewedAt = Date.now() - 0.5 * DAY;
    Object.assign(h.db.order_payment_links[0], {
      last_sent_at: ago(5.5),
      expires_at: new Date(renewedAt + 7 * DAY).toISOString(),
      payment_reminder_count: 0,
      payment_reminder_last_at: null,
      last_day_reminder_at: null,
    });
    const view = (await reminders()).link!;
    expect(view).toMatchObject({ sent: 0, nextIsLastDay: false });
    expect(Date.parse(view.nextDueAt!)).toBe(renewedAt + 3 * DAY);
  });

  it("nothing for a Pay in-store Order (its link was never emailed) or a Result not waiting on the customer", async () => {
    const r = await reminders();
    expect(r.instore).toBeNull();
    expect(r.captured).toBeNull();
  });
});
