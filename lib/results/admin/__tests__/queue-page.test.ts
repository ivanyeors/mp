import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: {} as Record<string, Array<Record<string, unknown>>> }));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});
vi.mock("@/lib/locations", () => ({ getLocations: async () => [] }));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));

const { loadQueueCounts } = await import("@/lib/results/admin/queue-counts");
const { listQueuePage } = await import("@/lib/results/admin/queue-page");
const { countQueue } = await import("@/lib/results/queue-counts");

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const result = (id: string, extra: Record<string, unknown>) => ({
  id,
  status: "held",
  source: "online_purchase",
  order_id: null,
  paired_build_id: null,
  customer_email: null,
  payment_intent_id: null,
  created_at: ago(1),
  updated_at: ago(1),
  ...extra,
});

beforeEach(() => {
  const dropped = Array.from({ length: 30 }, (_, i) =>
    result(`dropped-${i}`, { status: "declined", updated_at: ago(0.01 * (i + 1)) }),
  );
  const toDo = Array.from({ length: 4 }, (_, i) =>
    result(`to-do-${i}`, { payment_intent_id: `pi_${i}`, created_at: ago(5), updated_at: ago(5 + i) }),
  );
  h.db = { mp_config_responses: [...dropped, ...toDo], orders: [], order_payment_links: [] };
});

describe("the Results page's first load", () => {
  it("keeps loading pages until every To do and Waiting row is listed, though they are the least recently updated", async () => {
    const counts = await loadQueueCounts();
    if (!counts.ok) throw new Error(counts.error);
    expect(counts.counts.to_do).toBe(4);
    const list = await listQueuePage(counts.counts, 10);
    if (list.status !== 200) throw new Error(String(list.status));
    expect(countQueue(list.body.rows as never).to_do).toBe(4);
    expect(list.body.rows).toHaveLength(34);
  });

  it("stops at the first page when it already holds them", async () => {
    h.db.mp_config_responses = h.db.mp_config_responses.map((r) =>
      String(r.id).startsWith("to-do") ? { ...r, updated_at: ago(0) } : r,
    );
    const counts = await loadQueueCounts();
    if (!counts.ok) throw new Error(counts.error);
    const list = await listQueuePage(counts.counts, 10);
    if (list.status !== 200) throw new Error(String(list.status));
    expect(list.body.rows).toHaveLength(10);
    expect(countQueue(list.body.rows as never).to_do).toBe(4);
  });
});
