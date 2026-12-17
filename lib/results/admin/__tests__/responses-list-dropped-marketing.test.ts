import { beforeEach, describe, expect, it, vi } from "vitest";
import { droppedMarketingLabel } from "@/lib/results/dropped-marketing";

const h = vi.hoisted(() => ({
  db: {} as Record<string, Array<Record<string, unknown>>>,
  inReads: [] as { table: string; column: string; size: number }[],
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const admin = fakeSupabaseAdmin(h.db);
      return {
        ...admin,
        from(table: string) {
          const builder = admin.from(table) as unknown as Record<string, unknown>;
          const spied: Record<string, unknown> = new Proxy(builder, {
            get(target, key) {
              const v = target[key as string];
              if (typeof v !== "function") return v;
              return (...args: unknown[]) => {
                if (key === "in") h.inReads.push({ table, column: args[0] as string, size: (args[1] as unknown[]).length });
                const r = (v as (...a: unknown[]) => unknown).apply(target, args);
                return r === target ? spied : r;
              };
            },
          });
          return spied;
        },
      };
    },
  };
});
vi.mock("@/lib/locations", () => ({ getLocations: async () => [] }));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));

const { listMpConfigResponses } = await import("@/lib/results/admin/responses-list");

const result = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  status: null,
  source: "manual",
  order_id: null,
  paired_build_id: null,
  customer_id: null,
  customer_email: `${id}@x.test`,
  payment_intent_id: null,
  authorized_amount: null,
  topup_paid_at: null,
  assigned_at: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  data: { configurator: "full", name: id },
  ...extra,
});

const sent = (entity_id: string, step: string, status = "sent") => ({
  entity_id,
  template: `results.draft_reminder_${step}`,
  status,
});

beforeEach(() => {
  h.inReads = [];
  h.db = {
    mp_config_responses: [
      result("guest-reminded"),
      result("guest-not-yet"),
      result("staff-no-email", { customer_email: null, data: { name: "Walk in" } }),
      result("staff-linked", { customer_email: null, customer_id: "c-linked", data: { name: "Linked" } }),
      result("unsubscribed", { status: "declined", payment_intent_id: "pi_u", authorized_amount: 320 }),
      result("never-asked", { status: "held" }),
      result("no-customer"),
      result("waiting", { status: "assigned", payment_intent_id: "pi_w" }),
    ],
    customers: [
      { id: "c-1", email: "guest-reminded@x.test", marketing_email: "subscribed" },
      { id: "c-2", email: "guest-not-yet@x.test", marketing_email: "subscribed" },
      { id: "c-linked", email: "someone@x.test", marketing_email: "subscribed" },
      { id: "c-3", email: "unsubscribed@x.test", marketing_email: "unsubscribed" },
      { id: "c-4", email: "never-asked@x.test", marketing_email: "not_subscribed" },
      { id: "c-5", email: "waiting@x.test", marketing_email: "not_subscribed" },
    ],
    customer_emails: [
      sent("guest-reminded", "1d"),
      sent("guest-reminded", "1w"),
      sent("guest-reminded", "1m", "failed"),
      sent("guest-not-yet", "1d", "pending"),
    ],
    orders: [],
    order_payment_links: [],
  };
});

describe("the Results list says what marketing can do with each Dropped row", () => {
  it("returns dropped_marketing: reminders sent of 3, No consent, No email, or nothing", async () => {
    const res = await listMpConfigResponses();
    if (res.status !== 200) throw new Error(JSON.stringify(res.body));
    const byId = Object.fromEntries(res.body.rows.map((r) => [r.id, r.dropped_marketing]));
    expect(byId).toEqual({
      "guest-reminded": { state: "reminders_sent", sent: 2, of: 3 },
      "guest-not-yet": null,
      "staff-no-email": { state: "no_email" },
      "staff-linked": null,
      unsubscribed: { state: "no_consent" },
      "never-asked": { state: "no_consent" },
      "no-customer": { state: "no_consent" },
      waiting: null,
    });
    expect(droppedMarketingLabel(byId["guest-reminded"]!)).toBe("Reminder 2 of 3 sent");
    expect(droppedMarketingLabel(byId["unsubscribed"]!)).toBe("No consent");
    expect(droppedMarketingLabel(byId["staff-no-email"]!)).toBe("No email");
  });
});

describe("a full page of Dropped rows", () => {
  it("reads consent and the reminder ledger 150 ids at a time and still labels all 1000", async () => {
    const ids = Array.from({ length: 1000 }, (_, i) => `draft-${String(i).padStart(4, "0")}`);
    h.db.mp_config_responses = ids.map((id, i) => result(id, i % 2 ? { customer_id: `c-${id}`, customer_email: null } : {}));
    h.db.customers = ids.map((id, i) => ({ id: `c-${id}`, email: `${id}@x.test`, marketing_email: i % 3 ? "subscribed" : "unsubscribed" }));
    h.db.customer_emails = ids.map((id) => sent(id, "1d"));

    const res = await listMpConfigResponses({ limit: "1000" });
    if (res.status !== 200) throw new Error(JSON.stringify(res.body));
    expect(res.body.rows).toHaveLength(1000);
    res.body.rows.forEach((r, i) => {
      expect(r.dropped_marketing, r.id).toEqual(i % 3 ? { state: "reminders_sent", sent: 1, of: 3 } : { state: "no_consent" });
    });

    const marketingReads = h.inReads.filter(
      (r) => (r.table === "customer_emails" && r.column === "entity_id") || (r.table === "customers" && (r.column === "id" || r.column === "email")),
    );
    expect(marketingReads.filter((r) => r.table === "customer_emails")).toHaveLength(7);
    expect(Math.max(...marketingReads.map((r) => r.size))).toBe(150);
  });
});
