import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { DEFAULT_PAYMENT_REMINDER_SETTINGS as D } from "@/lib/payment-reminders";
import {
  linkReminderState,
  resultReminderState,
  type ResultReminderRow,
} from "@/lib/payment-reminders/targets";

const h = vi.hoisted(() => ({
  sent: [] as Array<{ to: string; subject: string; text: string }>,
  failSend: false,
  onSend: null as null | (() => void),
  timeline: vi.fn(async () => undefined),
}));

vi.mock("@/lib/email", () => ({
  getEmailTransport: () => ({
    name: "fake",
    send: async (e: { to: string; subject: string; text: string }) => {
      if (h.failSend) throw new Error("smtp down");
      h.sent.push(e);
      h.onSend?.();
      return { id: String(h.sent.length) };
    },
  }),
}));
vi.mock("@/lib/email/copy-store", async () => {
  const { defaultEmailCopy } = await import("@/lib/email/copy");
  return { loadEmailCopy: async (spec: Parameters<typeof defaultEmailCopy>[0]) => defaultEmailCopy(spec) };
});
vi.mock("@/lib/ecommerce/orders", () => ({ addOrderTimelineEvent: h.timeline }));
vi.mock("@/lib/stripe/close-checkout", () => ({ closeOpenCheckout: async () => "closed" }));

const { runPaymentLinkReminders } = await import("@/lib/payment-reminders/links");

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-10T02:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const ahead = (days: number) => new Date(NOW.getTime() + days * DAY).toISOString();

type Row = Record<string, unknown>;

function order(id: string, extra: Row = {}): Row {
  return {
    id,
    order_number: `MP-${id}`,
    customer_id: null,
    email: `${id}@x.test`,
    status: "pending",
    paid_at: null,
    currency: "SGD",
    subtotal: 100,
    shipping_amount: 0,
    discount_amount: 0,
    points_spent: 0,
    points_discount: 0,
    coupon_code: null,
    tax_amount: 0,
    total: 100,
    shipping_address: null,
    shipping_courier: null,
    notes: null,
    locale: "en-sg",
    stripe_session_id: null,
    created_at: ago(4),
    ...extra,
  };
}

function link(orderId: string, extra: Row = {}): Row {
  return {
    order_id: orderId,
    token: `00000000-0000-4000-8000-${orderId.padStart(12, "0")}`,
    expires_at: ahead(3),
    created_by_email: "staff@x.test",
    last_sent_at: ago(4),
    last_sent_to: `${orderId}@x.test`,
    send_count: 1,
    created_at: ago(4),
    payment_reminder_count: 0,
    payment_reminder_last_at: null,
    last_day_reminder_at: null,
    ...extra,
  };
}

let db: FakeDb;

beforeEach(() => {
  h.sent.length = 0;
  h.failSend = false;
  h.onSend = null;
  h.timeline.mockClear();
  db = {
    orders: [
      order("due"),
      order("paid", { paid_at: ago(1), status: "confirmed" }),
      order("cancelled", { status: "cancelled" }),
      order("expired"),
      order("lastday"),
      order("instore"),
    ],
    order_items: [],
    customers: [],
    order_payment_links: [
      link("due"),
      link("paid"),
      link("cancelled"),
      link("expired", { expires_at: ago(1) }),
      link("lastday", {
        expires_at: ahead(0.5),
        last_sent_at: ago(6.5),
        payment_reminder_count: 3,
        payment_reminder_last_at: ago(3),
      }),
      link("instore", { last_sent_at: null, last_sent_to: null, send_count: 0 }),
    ],
  };
});

const run = (admin = fakeSupabaseAdmin(db)) =>
  runPaymentLinkReminders(admin as never, { origin: "https://custom.mpillow.com", now: NOW, settings: D });

const linkOf = (id: string) => db.order_payment_links.find((l) => l.order_id === id)!;

describe("Payment link reminders in the daily job", () => {
  it("reminds only the unpaid, unexpired links that were emailed and are due: never a paid, cancelled or expired one, or a Pay in-store Order's unsent link", async () => {
    const before = JSON.parse(JSON.stringify(db.orders));
    const summary = await run();
    expect(summary).toEqual({ ok: true, scanned: 2, reminded: 2, errors: [] });
    expect(h.sent.map((e) => e.to).sort()).toEqual(["due@x.test", "lastday@x.test"]);
    expect(db.orders).toEqual(before);
  });

  it("counts a usual reminder and stamps a last-day one without counting it", async () => {
    await run();
    expect(linkOf("due")).toMatchObject({ payment_reminder_count: 1, payment_reminder_last_at: NOW.toISOString() });
    expect(linkOf("lastday")).toMatchObject({
      payment_reminder_count: 3,
      payment_reminder_last_at: ago(3),
      last_day_reminder_at: NOW.toISOString(),
    });
    const lastDay = h.sent.find((e) => e.to === "lastday@x.test")!;
    expect(lastDay.subject).toMatch(/^Last day to pay/);
    expect(h.sent.find((e) => e.to === "due@x.test")!.subject).toMatch(/^Reminder:/);
  });

  it("sends nothing the next run: the count, and the last-day stamp, hold", async () => {
    await run();
    h.sent.length = 0;
    const again = await runPaymentLinkReminders(fakeSupabaseAdmin(db) as never, {
      origin: "https://custom.mpillow.com",
      now: new Date(NOW.getTime() + 6 * 60 * 60 * 1000),
      settings: D,
    });
    expect(again).toMatchObject({ ok: true, reminded: 0 });
    expect(h.sent).toEqual([]);
  });

  it("sends nothing when the Payment reminder settings are off", async () => {
    const summary = await runPaymentLinkReminders(fakeSupabaseAdmin(db) as never, {
      origin: "https://custom.mpillow.com",
      now: NOW,
      settings: { ...D, enabled: false },
    });
    expect(summary).toMatchObject({ ok: true, reminded: 0 });
    expect(h.sent).toEqual([]);
  });

  it("reports a reminder that was sent but whose counter could not be saved", async () => {
    const base = fakeSupabaseAdmin(db);
    const admin = {
      from(table: string) {
        const q = base.from(table) as unknown as Record<string, unknown>;
        if (table !== "order_payment_links") return q;
        q.update = () => {
          const failed = { data: null, error: { message: "db offline" } };
          const chain: Record<string, unknown> = {
            eq: () => chain,
            select: () => chain,
            then: (res: (v: unknown) => unknown) => Promise.resolve(failed).then(res),
          };
          return chain;
        };
        return q;
      },
    };
    const summary = await run(admin as never);
    expect(h.sent).toHaveLength(2);
    expect(summary).toMatchObject({ ok: true, reminded: 0 });
    expect(summary.ok && [...summary.errors].sort()).toEqual([
      "due: payment link reminder sent but counter not advanced (db offline) — it will re-send",
      "lastday: payment link reminder sent but counter not advanced (db offline) — it will re-send",
    ]);
  });

  const interrupting = (change: (call: number, table: string) => void) => {
    const base = fakeSupabaseAdmin(db);
    let call = 0;
    return {
      from(table: string) {
        change(++call, table);
        return base.from(table);
      },
    };
  };

  it.each([
    ["paid", (id: string) => Object.assign(db.orders.find((o) => o.id === id)!, { paid_at: NOW.toISOString(), status: "confirmed" })],
    ["cancelled", (id: string) => Object.assign(db.orders.find((o) => o.id === id)!, { status: "cancelled" })],
    [
      "renewed by a resend",
      (id: string) =>
        Object.assign(linkOf(id), { expires_at: ahead(7), last_sent_at: NOW.toISOString(), payment_reminder_count: 0 }),
    ],
  ])("skips a link %s after the run listed it, and counts nothing", async (_, change) => {
    db.order_payment_links = db.order_payment_links.filter((l) => l.order_id === "due");
    const admin = interrupting((call) => call === 2 && change("due"));
    const summary = await run(admin as never);
    expect(h.sent).toEqual([]);
    expect(summary).toEqual({ ok: true, scanned: 1, reminded: 0, errors: [] });
    expect(h.timeline).not.toHaveBeenCalled();
    expect(linkOf("due")).toMatchObject({ payment_reminder_count: 0, payment_reminder_last_at: null, last_day_reminder_at: null });
  });

  it("a stamp that matches no row (renewed while the email went) is not counted and writes no timeline line", async () => {
    db.order_payment_links = db.order_payment_links.filter((l) => l.order_id === "due");
    h.onSend = () => Object.assign(linkOf("due"), { expires_at: ahead(7), last_sent_at: NOW.toISOString() });
    const summary = await run();
    expect(h.sent).toHaveLength(1);
    expect(summary).toEqual({ ok: true, scanned: 1, reminded: 0, errors: [] });
    expect(h.timeline).not.toHaveBeenCalled();
    expect(linkOf("due").payment_reminder_count).toBe(0);
  });

  it("a resend whose email failed on day 5, after a day-3 reminder, restarts the schedule from the renewal", async () => {
    const { renewPayLink } = await import("@/lib/staff-orders/link");
    db.order_payment_links = db.order_payment_links.filter((l) => l.order_id === "due");
    const sentDay0 = new Date(NOW.getTime() - 5 * DAY);
    Object.assign(linkOf("due"), {
      last_sent_at: sentDay0.toISOString(),
      expires_at: new Date(sentDay0.getTime() + 7 * DAY).toISOString(),
      payment_reminder_count: 1,
      payment_reminder_last_at: new Date(sentDay0.getTime() + 3 * DAY).toISOString(),
    });
    await renewPayLink(fakeSupabaseAdmin(db) as never, "due", NOW);
    expect(linkOf("due").last_sent_at).toBe(sentDay0.toISOString());

    const at = (days: number) =>
      runPaymentLinkReminders(fakeSupabaseAdmin(db) as never, {
        origin: "https://custom.mpillow.com",
        now: new Date(NOW.getTime() + days * DAY),
        settings: D,
      });
    expect(await at(1 / 24)).toMatchObject({ ok: true, reminded: 0 });
    expect(await at(2.9)).toMatchObject({ ok: true, reminded: 0 });
    expect(h.sent).toEqual([]);
    expect(await at(3)).toMatchObject({ ok: true, reminded: 1 });
    expect(linkOf("due").payment_reminder_count).toBe(1);
  });

  it("reports a send that failed and saves nothing for it", async () => {
    h.failSend = true;
    const summary = await run();
    expect(summary).toMatchObject({ ok: true, reminded: 0 });
    expect(summary.ok && summary.errors.every((e) => /payment link reminder smtp down/.test(e))).toBe(true);
    expect(linkOf("due").payment_reminder_count).toBe(0);
  });

  it("starts the count again when Staff resend (a renewed link)", async () => {
    const { renewPayLink } = await import("@/lib/staff-orders/link");
    linkOf("due").payment_reminder_count = 2;
    linkOf("due").last_day_reminder_at = ago(1);
    await renewPayLink(fakeSupabaseAdmin(db) as never, "due", NOW);
    linkOf("due").last_sent_at = NOW.toISOString();
    expect(linkOf("due")).toMatchObject({
      payment_reminder_count: 0,
      payment_reminder_last_at: null,
      last_day_reminder_at: null,
      expires_at: ahead(7),
    });
    const state = linkReminderState(linkOf("due") as never, { status: "pending", paid_at: null, email: "a@x.test" }, NOW);
    expect(state?.assignedAt.toISOString()).toBe(NOW.toISOString());
  });
});

describe("what is waiting on the customer", () => {
  const assigned: ResultReminderRow = {
    status: "assigned",
    customer_email: "a@x.test",
    payment_intent_id: "pi_1",
    topup_paid_at: null,
    created_at: ago(5),
    card_authorized_at: null,
    assigned_at: ago(1),
    payment_reminder_last_at: null,
    payment_reminder_count: 0,
    last_day_reminder_at: null,
  };

  it("an assigned Result is reminded until the card hold ends", () => {
    const state = resultReminderState(assigned)!;
    expect(state.notAfter?.toISOString()).toBe(ahead(2));
  });

  it.each(["accepted", "declined", "cancelled", "expired", "captured", "awaiting_payment", "held", null])(
    "a %s Result is not",
    (status) => {
      expect(resultReminderState({ ...assigned, status })).toBeNull();
    },
  );

  it("a paid one is not", () => {
    expect(resultReminderState({ ...assigned, topup_paid_at: ago(0.1) })).toBeNull();
    expect(resultReminderState({ ...assigned, payment_intent_id: null, topup_paid_at: ago(0.1) })).toBeNull();
  });

  it("one with no email cannot be", () => {
    expect(resultReminderState({ ...assigned, customer_email: null })).toBeNull();
  });

  it("an Assisted customisation (no hold) has no end", () => {
    expect(resultReminderState({ ...assigned, payment_intent_id: null })!.notAfter).toBeNull();
  });

  const waiting = {
    expires_at: ahead(3),
    last_sent_at: ago(4),
    payment_reminder_count: 0,
    payment_reminder_last_at: null,
    last_day_reminder_at: null,
  };

  it("a Payment link is reminded from when it was made until it expires", () => {
    const state = linkReminderState(waiting, { status: "pending", paid_at: null, email: "a@x.test" }, NOW)!;
    expect(state.assignedAt.toISOString()).toBe(ago(4));
    expect(state.notAfter?.toISOString()).toBe(ahead(3));
  });

  it.each([
    ["paid", { status: "confirmed", paid_at: ago(1) }],
    ["paid, status not yet moved", { status: "pending", paid_at: ago(1) }],
    ["cancelled", { status: "cancelled", paid_at: null }],
  ])("a %s Order's link is not", (_label, o) => {
    expect(linkReminderState(waiting, { ...o, email: "a@x.test" }, NOW)).toBeNull();
  });

  it("a link never emailed (Pay in-store, or a Staff order made without the email) is not", () => {
    expect(linkReminderState({ ...waiting, last_sent_at: null }, { status: "pending", paid_at: null, email: "a@x.test" }, NOW)).toBeNull();
  });

  it("the schedule runs from when the link was last emailed", () => {
    const state = linkReminderState({ ...waiting, last_sent_at: ago(1) }, { status: "pending", paid_at: null, email: "a@x.test" }, NOW)!;
    expect(state.assignedAt.toISOString()).toBe(ago(1));
  });

  it("an expired link is not", () => {
    expect(linkReminderState({ ...waiting, expires_at: ago(0.01) }, { status: "pending", paid_at: null, email: "a@x.test" }, NOW)).toBeNull();
  });
});
