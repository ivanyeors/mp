import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as Record<string, Array<Record<string, unknown>>>,
  sent: [] as Array<{ to: string; subject: string; text: string }>,
  failResultUpdate: false,
  releaseHold: vi.fn(),
  capture: vi.fn(),
  intents: {} as Record<string, { status: string; amount_received?: number } | Error>,
  intentReads: [] as string[],
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const base = fakeSupabaseAdmin(h.db as FakeDb);
      return {
        rpc: async () => ({ data: 0, error: null }),
        from(table: string) {
          const q = base.from(table) as unknown as Record<string, unknown>;
          if (table === "mp_config_responses" && h.failResultUpdate) {
            q.update = () => {
              const failed = { data: null, error: { message: "db offline" } };
              const chain: Record<string, unknown> = {
                eq: () => chain,
                select: () => chain,
                then: (res: (v: unknown) => unknown) => Promise.resolve(failed).then(res),
              };
              return chain;
            };
          }
          return q;
        },
      };
    },
  };
});
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));
vi.mock("@/lib/email", () => ({
  getEmailTransport: () => ({
    name: "fake",
    send: async (e: { to: string; subject: string; text: string }) => (h.sent.push(e), { id: "1" }),
  }),
}));
vi.mock("@/lib/email/copy-store", async () => {
  const { defaultEmailCopy } = await import("@/lib/email/copy");
  return { loadEmailCopy: async (spec: Parameters<typeof defaultEmailCopy>[0]) => defaultEmailCopy(spec) };
});
vi.mock("@/lib/stripe/client", () => ({
  getStripe: () => ({
    paymentIntents: {
      retrieve: async (id: string) => {
        h.intentReads.push(id);
        const intent = h.intents[id] ?? { status: "requires_capture" };
        if (intent instanceof Error) throw intent;
        return { id, ...intent };
      },
    },
  }),
}));
vi.mock("@/lib/authorization-hold", () => ({ releaseHold: h.releaseHold, captureHold: h.capture }));
vi.mock("@/lib/ecommerce/orders", () => ({ addOrderTimelineEvent: async () => undefined }));
vi.mock("@/lib/telegram/notify", () => ({ sendTelegram: async () => "sent" }));
const ok = async () => ({ ok: true });
vi.mock("@/lib/results/sizing-photo-drive", () => ({ runSizingPhotoMoves: ok }));
vi.mock("@/lib/analytics/journey/ga-sync", () => ({ runGaSync: ok }));
vi.mock("@/lib/analytics/ad-conversions/upload", () => ({ runConversionUploadFromEnv: ok }));
vi.mock("@/lib/seo-metrics/ingest-gsc", () => ({ runGscIngestFromEnv: ok }));
vi.mock("@/lib/analytics/ad-spend/ingest", () => ({ runAdSpendIngestFromEnv: ok }));
vi.mock("@/lib/configurator/pre-order-restock", () => ({ runPreOrderRestockNotices: ok }));
vi.mock("@/lib/reviews/google-sync", () => ({ syncGoogleReviews: ok }));
vi.mock("@/lib/reviews/places-poll", () => ({ pollPlacesReviews: ok }));
vi.mock("@/lib/aftercare/job", () => ({ runAftercareMessages: ok }));
vi.mock("@/lib/draft-reminders/server", () => ({ runDraftReminders: ok }));
vi.mock("@/lib/email-campaigns/keep-sending-server", () => ({ runKeptSendingFromEnv: ok }));
vi.mock("@/lib/points/earn", () => ({ runPointsEarn: ok, runPointsMilestones: ok }));
vi.mock("@/lib/points/spend", () => ({ releaseStalePointReservations: ok }));
vi.mock("@/lib/staff-orders/expire", () => ({ expireStaffOrderLinks: ok }));
vi.mock("@/lib/results/card-request-expire", () => ({ expireCardRequests: ok }));
vi.mock("@/lib/crm/telegram-updates-server", () => ({ runCrmTelegramUpdates: ok }));
vi.mock("@/lib/social-inbox/status", () => ({ runSocialInboxMaintenance: ok }));
vi.mock("@/app/sitemap", () => ({ default: async () => [] }));
vi.mock("@/lib/seo-metrics/inspect-urls", () => ({ runUrlInspectionsFromEnv: ok }));
vi.mock("@/lib/seo-metrics/ahrefs-dr", () => ({ runAhrefsDrFromEnv: ok }));
vi.mock("@/lib/seo-metrics/ingest-bing", () => ({ runBingIngestFromEnv: ok }));
vi.mock("@/lib/seo-metrics/site-audit", () => ({ runSiteAuditFromEnv: ok }));
vi.mock("@/lib/seo-metrics/pagespeed", () => ({ runPageSpeedFromEnv: ok }));
vi.mock("@/lib/seo-metrics/ingest-referrals", () => ({ runReferralIngestFromEnv: ok }));

const { GET } = await import("@/app/api/cron/results-sla/route");

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

function result(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    status: "assigned",
    source: "online_purchase",
    created_at: ago(4),
    card_authorized_at: null,
    last_reminder_at: null,
    payment_intent_id: `pi_${id}`,
    filling_template_id: 1,
    customer_email: `${id}@x.test`,
    access_token: `tok-${id}`,
    product_type: "pillow",
    final_amount: 300,
    currency: "SGD",
    shipping_address: { country: "SG" },
    assigned_at: ago(3.5),
    payment_reminder_last_at: null,
    payment_reminder_count: 0,
    last_day_reminder_at: null,
    topup_paid_at: null,
    paired_build_id: null,
    authorized_amount: 300,
    ...extra,
  };
}

function order(id: string, email: string) {
  return {
    id,
    order_number: `MP-${id}`,
    customer_id: null,
    email,
    status: "pending",
    paid_at: null,
    currency: "SGD",
    subtotal: 300,
    shipping_amount: 0,
    discount_amount: 0,
    points_spent: 0,
    points_discount: 0,
    coupon_code: null,
    tax_amount: 0,
    total: 300,
    shipping_address: null,
    shipping_courier: null,
    notes: null,
    locale: "en-sg",
    stripe_session_id: null,
    created_at: ago(3.5),
  };
}

function payLink(orderId: string, extra: Record<string, unknown>) {
  return {
    order_id: orderId,
    token: `00000000-0000-4000-8000-0000000000${orderId === "o-link" ? "01" : "02"}`,
    expires_at: new Date(Date.parse(ago(3.5)) + 7 * DAY).toISOString(),
    created_by_email: "staff@x.test",
    created_at: ago(3.5),
    payment_reminder_count: 0,
    payment_reminder_last_at: null,
    last_day_reminder_at: null,
    ...extra,
  };
}

const tick = async () => {
  const res = await GET(new Request("https://x.test/api/cron/results-sla"));
  return (await res.json()) as { paymentReminded: number; errors: string[]; paymentLinkReminders: unknown };
};

const resultEmails = () => h.sent.filter((e) => e.to !== "link@x.test");
const row = (id: string) => h.db.mp_config_responses.find((r) => r.id === id)!;

beforeEach(() => {
  delete process.env.CRON_SECRET;
  h.sent.length = 0;
  h.failResultUpdate = false;
  h.releaseHold.mockReset();
  h.capture.mockReset();
  h.intents = {};
  h.intentReads = [];
  h.db = {
    mp_config_responses: [
      result("due"),
      result("lastday", { created_at: ago(6.5), assigned_at: ago(1.5) }),
      result("paid", { topup_paid_at: ago(1) }),
      result("accepted", { status: "accepted" }),
      result("declined", { status: "declined" }),
      result("cancelled", { status: "cancelled" }),
      result("expired", { status: "expired" }),
      result("captured", { status: "captured" }),
      result("instore", { status: "awaiting_payment", payment_intent_id: null, order_id: "o-instore" }),
      result("noemail", { customer_email: null }),
    ],
    orders: [order("o-instore", "instore@x.test"), order("o-link", "link@x.test")],
    order_items: [],
    customers: [],
    order_payment_links: [
      payLink("o-instore", { last_sent_at: null, last_sent_to: null, send_count: 0 }),
      payLink("o-link", { last_sent_at: ago(3.5), last_sent_to: "link@x.test", send_count: 1 }),
    ],
  };
});

describe("Payment reminders for Results in the daily job", () => {
  it("reminds an assigned Result that is due and one on its hold's last day, and nobody else", async () => {
    const body = await tick();
    expect(body.errors).toEqual([]);
    expect(resultEmails().map((e) => e.to).sort()).toEqual(["due@x.test", "lastday@x.test"]);
    expect(body.paymentReminded).toBe(2);
    expect(h.sent.find((e) => e.to === "lastday@x.test")!.subject).toMatch(/^Last day/);
    expect(h.sent.find((e) => e.to === "lastday@x.test")!.text).toMatch(/^Your card hold ends on \w{3}, \d{1,2} \w{3} \d{4}, \d{1,2}:\d{2}/);
  });

  it("counts the usual reminder and only stamps the last-day one", async () => {
    await tick();
    expect(row("due")).toMatchObject({ payment_reminder_count: 1, last_day_reminder_at: null });
    expect(row("lastday")).toMatchObject({ payment_reminder_count: 0, payment_reminder_last_at: null });
    expect(row("lastday").last_day_reminder_at).toEqual(expect.any(String));
  });

  it("changes no status and touches no money", async () => {
    const statuses = h.db.mp_config_responses.map((r) => [r.id, r.status]);
    await tick();
    expect(h.db.mp_config_responses.map((r) => [r.id, r.status])).toEqual(statuses);
    expect(h.releaseHold).not.toHaveBeenCalled();
    expect(h.capture).not.toHaveBeenCalled();
  });

  it("sends the last-day reminder once", async () => {
    await tick();
    h.sent.length = 0;
    await tick();
    expect(h.sent).toEqual([]);
  });

  it("reports a reminder sent whose counter could not be saved, as before", async () => {
    h.failResultUpdate = true;
    const body = await tick();
    expect(resultEmails()).toHaveLength(2);
    expect(body.paymentReminded).toBe(0);
    expect([...body.errors].sort()).toEqual([
      "due: balance-due email sent but counter not advanced (db offline) — it will re-send",
      "lastday: balance-due email sent but counter not advanced (db offline) — it will re-send",
    ]);
  });

  it("runs the Payment link reminders too: the emailed link is reminded, the Pay in-store Order's unsent link is not", async () => {
    const body = await tick();
    expect(body.paymentLinkReminders).toEqual({ ok: true, scanned: 1, reminded: 1, errors: [] });
    expect(h.sent.some((e) => e.to === "link@x.test")).toBe(true);
    expect(h.sent.some((e) => e.to === "instore@x.test")).toBe(false);
  });
});

describe("A hold that ends after the money was taken (PRD results-vs-orders slice 08)", () => {
  const ended = (id: string, extra: Record<string, unknown> = {}) =>
    result(id, { created_at: ago(8), assigned_at: ago(7.5), ...extra });
  const run = async () => {
    const res = await GET(new Request("https://x.test/api/cron/results-sla"));
    return (await res.json()) as { expired: number; paidAtHoldEnd: string[]; errors: string[] };
  };

  it("an assigned Result past its hold whose intent succeeded is not expired, emailed, reminded or released, and lands in To do", async () => {
    const { resultStage, bucketFor } = await import("@/lib/results/result-stage");
    h.db.mp_config_responses = [ended("paidend")];
    h.intents = { pi_paidend: { status: "succeeded", amount_received: 30000 } };
    const body = await run();
    expect(body.errors).toEqual([]);
    expect(body.expired).toBe(0);
    expect(body.paidAtHoldEnd).toEqual(["paidend"]);
    expect(row("paidend").status).toBe("accepted");
    expect(row("paidend").order_id ?? null).toBeNull();
    expect(resultEmails()).toEqual([]);
    expect(h.releaseHold).not.toHaveBeenCalled();
    expect(h.capture).not.toHaveBeenCalled();
    const facts = { ...row("paidend"), order: null } as Parameters<typeof resultStage>[0];
    const stage = resultStage(facts);
    expect(bucketFor({ ...stage, status: "accepted", order_id: null })).toBe("to_do");

    h.sent.length = 0;
    const again = await run();
    expect(again.paidAtHoldEnd).toEqual([]);
    expect(resultEmails()).toEqual([]);
    expect(row("paidend").status).toBe("accepted");
  });

  it("an unpaid hold that ends is still expired and emailed, as before", async () => {
    h.db.mp_config_responses = [ended("unpaid")];
    const body = await run();
    expect(body.expired).toBe(1);
    expect(row("unpaid").status).toBe("expired");
    expect(resultEmails().map((e) => e.to)).toEqual(["unpaid@x.test"]);
  });

  it("a Stripe read that fails expires nothing and says so", async () => {
    h.db.mp_config_responses = [ended("blind")];
    h.intents = { pi_blind: new Error("stripe down") };
    const body = await run();
    expect(body.expired).toBe(0);
    expect(row("blind").status).toBe("assigned");
    expect(resultEmails()).toEqual([]);
    expect(h.releaseHold).not.toHaveBeenCalled();
    expect(body.errors).toEqual(["blind: could not read the hold from Stripe (stripe down), left as it is"]);
  });

  it("reads Stripe only for a Result at its hold's end", async () => {
    await run();
    expect(h.intentReads).toEqual([]);
  });

  it("a Paired build paid at its hold's end moves both members to accepted and emails neither", async () => {
    h.db.mp_config_responses = [
      ended("anchor", { paired_build_id: "anchor", payment_intent_id: "pi_pair" }),
      ended("mate", { paired_build_id: "anchor", payment_intent_id: "pi_pair", product_type: "bolster" }),
    ];
    h.intents = { pi_pair: { status: "succeeded", amount_received: 60000 } };
    const body = await run();
    expect(body.expired).toBe(0);
    expect(body.paidAtHoldEnd).toEqual(["anchor"]);
    expect(h.db.mp_config_responses.map((r) => r.status)).toEqual(["accepted", "accepted"]);
    expect(resultEmails()).toEqual([]);
    expect(h.intentReads).toEqual(["pi_pair"]);
  });
});
