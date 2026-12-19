import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  row: { id: "", status: "pending" } as Record<string, unknown>,
  rpc: vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: null }>>(async () => ({ data: 100, error: null })),
}));

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    rpc: h.rpc,
    from: () => {
      const b = {
        update: (p: Record<string, unknown>) => (Object.assign(h.row, p), b),
        eq: () => b,
        select: () => b,
        single: async () => ({ data: { ...h.row }, error: null }),
        maybeSingle: async () => ({ data: { ...h.row }, error: null }),
      };
      return b;
    },
  }),
}));

const { PATCH } = await import("@/app/api/shop/reviews/[id]/route");

const ID = "5a5a5a5a-1111-4222-8333-444455556666";
const patch = (body: Record<string, unknown>) =>
  PATCH(new Request("http://x.test", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id: ID }) });

beforeEach(() => {
  h.row = { id: ID, status: "pending", rating: 4 };
  h.rpc.mockClear();
});

describe("approving a Shop review from the Admin Panel", () => {
  it("pays the review's points through grant_review_checked", async () => {
    expect((await patch({ status: "approved" })).status).toBe(200);
    expect(h.rpc.mock.calls).toEqual([["grant_review_checked", { p_review_id: ID }]]);
  });

  it("pays when a rejected review is approved", async () => {
    h.row.status = "rejected";
    await patch({ status: "approved" });
    expect(h.rpc.mock.calls).toEqual([["grant_review_checked", { p_review_id: ID }]]);
  });

  it("pays nothing for an edit of a review already approved, even one that sends approved again", async () => {
    h.row.status = "approved";
    expect((await patch({ author_name: "Mei T." })).status).toBe(200);
    expect((await patch({ status: "approved" })).status).toBe(200);
    expect((await patch({ status: "approved", rating: 5, title: "Better" })).status).toBe(200);
    expect(h.row).toMatchObject({ status: "approved", author_name: "Mei T.", rating: 5, title: "Better" });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("pays nothing when the review is rejected or left pending", async () => {
    await patch({ status: "rejected" });
    h.row.status = "pending";
    await patch({ rating: 5 });
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
