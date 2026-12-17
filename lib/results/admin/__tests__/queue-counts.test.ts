import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: {} as Record<string, Array<Record<string, unknown>>>, maxRows: undefined as number | undefined }));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db, { maxRows: h.maxRows }) };
});
vi.mock("@/lib/locations", () => ({ getLocations: async () => [] }));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));

const { loadQueueCounts } = await import("@/lib/results/admin/queue-counts");
const { listMpConfigResponses } = await import("@/lib/results/admin/responses-list");
const { countQueue } = await import("@/lib/results/queue-counts");

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const ahead = (days: number) => new Date(Date.now() + days * DAY).toISOString();

const result = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  status: "held",
  source: "online_purchase",
  order_id: null,
  paired_build_id: null,
  customer_email: `${id}@x.test`,
  payment_intent_id: null,
  topup_paid_at: null,
  authorized_amount: null,
  archived_at: null,
  created_at: ago(1),
  updated_at: ago(0),
  card_authorized_at: null,
  assigned_at: null,
  ...extra,
});

beforeEach(() => {
  h.maxRows = undefined;
  h.db = {
    mp_config_responses: [
      result("needs-assign", { payment_intent_id: "pi_1" }),
      result("pair-anchor", { payment_intent_id: "pi_2", paired_build_id: "pair-anchor" }),
      result("pair-companion", { payment_intent_id: "pi_2", paired_build_id: "pair-anchor" }),
      result("unpaid-no-link", { status: "awaiting_payment", order_id: "o-nolink" }),
      result("unpaid-link-live", { status: "awaiting_payment", order_id: "o-live" }),
      result("did-not-pay", { assigned_at: ago(2) }),
      result("hold-rotting", { status: "assigned", payment_intent_id: "pi_3", created_at: ago(7), assigned_at: ago(6.5) }),
      result("paid-needs-attention", { status: "captured", order_id: "o-paid" }),
      result("archived", { source: "manual", archived_at: ago(1) }),
    ],
    orders: [
      { id: "o-nolink", order_number: "MP-1", status: "pending", paid_at: null, needs_attention: false },
      { id: "o-live", order_number: "MP-2", status: "pending", paid_at: null, needs_attention: false },
      { id: "o-paid", order_number: "MP-3", status: "confirmed", paid_at: ago(1), needs_attention: true },
    ],
    order_payment_links: [{ order_id: "o-live", last_sent_at: ago(1), expires_at: ahead(5) }],
  };
});

const pageCounts = async () => {
  const list = await listMpConfigResponses({ limit: "200", offset: "0" });
  if (list.status !== 200) throw new Error(String(list.status));
  return countQueue(list.body.rows as never);
};

describe("the Results count the sidebar badge reads", () => {
  it("equals the counts the Results page computes from the same rows, pairs included", async () => {
    const loaded = await loadQueueCounts();
    expect(loaded).toEqual({ ok: true, counts: await pageCounts() });
    expect(loaded.ok && loaded.counts).toEqual({ to_do: 3, waiting: 2, done: 1, dropped: 1, archived: 1 });
  });

  it("reads every Result, past a server cap on rows per read, rather than counting a short page", async () => {
    for (let i = 0; i < 7; i++) h.db.mp_config_responses.push(result(`more-${i}`, { payment_intent_id: `pi_m${i}`, created_at: ago(0.1) }));
    h.maxRows = 2;
    const loaded = await loadQueueCounts();
    expect(loaded.ok && loaded.counts.to_do).toBe(10);
  });
});
