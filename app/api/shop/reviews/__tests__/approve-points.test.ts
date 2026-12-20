import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  row: { id: "", status: "pending" } as Record<string, unknown>,
  rpc: vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: null }>>(),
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
const approveCall = ["approve_shop_review", { p_review_id: ID, p_from: ["pending", "rejected"] }];

beforeEach(() => {
  h.row = { id: ID, status: "pending", rating: 4 };
  h.rpc.mockReset();
  h.rpc.mockImplementation(async (_fn, args) => {
    if (h.row.status === "approved" || !(args.p_from as string[]).includes(h.row.status as string)) return { data: null, error: null };
    h.row.status = "approved";
    return { data: 100, error: null };
  });
});

describe("approving a Shop review from the Admin Panel", () => {
  it("approves and pays in one call to approve_shop_review", async () => {
    expect((await patch({ status: "approved" })).status).toBe(200);
    expect(h.rpc.mock.calls).toEqual([approveCall]);
    expect(h.row.status).toBe("approved");
  });

  it("approves a rejected review the same way", async () => {
    h.row.status = "rejected";
    await patch({ status: "approved" });
    expect(h.rpc.mock.calls).toEqual([approveCall]);
    expect(h.row.status).toBe("approved");
  });

  it("never asks to move a review from approved, so an edit of one already approved pays nothing", async () => {
    h.row.status = "approved";
    expect((await patch({ author_name: "Mei T." })).status).toBe(200);
    expect((await patch({ status: "approved" })).status).toBe(200);
    expect((await patch({ status: "approved", rating: 5, title: "Better" })).status).toBe(200);
    expect(h.row).toMatchObject({ status: "approved", author_name: "Mei T.", rating: 5, title: "Better" });
    expect(h.rpc.mock.calls).toEqual([approveCall, approveCall]);
    expect(await Promise.all(h.rpc.mock.results.map((r) => r.value))).toEqual([
      { data: null, error: null },
      { data: null, error: null },
    ]);
  });

  it("saves the edit first, then says the points failed and leaves it pending, so approving it again pays", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    h.rpc.mockImplementationOnce(() => Promise.reject(new Error("network")));
    const failed = await patch({ status: "approved", title: "Edited" });
    expect(failed.status).toBe(502);
    expect((await failed.json()).error).toMatch(/could not be paid.*Approve it again/);
    expect(h.row).toEqual({ id: ID, status: "pending", rating: 4, title: "Edited" });

    expect((await patch({ status: "approved" })).status).toBe(200);
    expect(h.row).toMatchObject({ status: "approved", title: "Edited" });
    expect(h.rpc).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });

  it("never approves before the edit is saved", async () => {
    const order: string[] = [];
    h.rpc.mockImplementationOnce(async () => (order.push("approve"), { data: 100, error: null }));
    const before = h.row;
    h.row = new Proxy(before, { set: (t, k, v) => (k === "title" && order.push("edit"), Reflect.set(t, k, v)) });
    await patch({ status: "approved", title: "Edited" });
    expect(order).toEqual(["edit", "approve"]);
  });

  it("pays nothing when the review is rejected or left pending", async () => {
    await patch({ status: "rejected" });
    h.row.status = "pending";
    await patch({ rating: 5 });
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
