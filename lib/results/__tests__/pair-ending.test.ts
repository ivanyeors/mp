import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as shared from "@/app/api/results/__tests__/paired-build.fakes";
import { cascadeEnding, loadEndingPlan } from "../pair-ending";

type Row = Record<string, unknown>;

function fakeAdmin(rows: Row[]) {
  const from = () => {
    const filters: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    const b = {
      select: () => b,
      update: (p: Row) => ((patch = p), b),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
      in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
      then: (resolve: (v: unknown) => unknown) => {
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (patch) hit.forEach((r) => Object.assign(r, patch));
        return Promise.resolve({ data: hit, error: null }).then(resolve);
      },
    };
    return b;
  };
  return { from } as unknown as SupabaseClient;
}

const pair = (anchorStatus: string, companionStatus: string) => [
  { id: "a", paired_build_id: "a", status: anchorStatus, payment_intent_id: "pi", authorized_amount: 300 },
  { id: "b", paired_build_id: "a", status: companionStatus, payment_intent_id: "pi", authorized_amount: 120 },
];

describe("loadEndingPlan + cascadeEnding", () => {
  it("ending the anchor frees the whole hold and ends the companion", async () => {
    const rows = pair("assigned", "held");
    const admin = fakeAdmin(rows);
    const plan = await loadEndingPlan(admin, rows[0]);
    expect(plan).toEqual({
      releaseHold: true,
      cascadeTo: "b",
      intentAmount: 420,
      partner: { id: "b", status: "held" },
    });
    await cascadeEnding(admin, plan, "declined");
    expect(rows[1].status).toBe("declined");
  });

  it("ending the companion keeps the hold for a live anchor", async () => {
    const rows = pair("assigned", "assigned");
    const plan = await loadEndingPlan(fakeAdmin(rows), rows[1]);
    expect(plan).toMatchObject({ releaseHold: false, cascadeTo: null });
  });

  it("never cascades onto a companion that already moved on", async () => {
    const rows = pair("assigned", "captured");
    const admin = fakeAdmin(rows);
    await cascadeEnding(admin, { releaseHold: true, cascadeTo: "b" }, "cancelled");
    expect(rows[1].status).toBe("captured");
  });

  it("an unpaired Result needs no lookup", async () => {
    const row = { id: "c", paired_build_id: null, payment_intent_id: "pi", authorized_amount: 99 };
    expect(await loadEndingPlan(fakeAdmin([]), row)).toEqual({
      releaseHold: true,
      cascadeTo: null,
      intentAmount: 99,
      partner: null,
    });
  });
});

describe("cascadeEnding says whether it ended the partner", () => {
  const admin = shared.fakeAdmin as unknown as SupabaseClient;
  const plan = { releaseHold: true, cascadeTo: "b" };
  const cascadeUpdate = (_patch: unknown, filters: string[]) => filters.includes("status=in.(held,assigned)");
  const partner = () => shared.row("mp_config_responses", "b");

  beforeEach(() => {
    shared.resetDb({ mp_config_responses: pair("cancelled", "assigned") });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("true when the update ended the partner", async () => {
    expect(await cascadeEnding(admin, plan, "cancelled")).toBe(true);
    expect(partner()?.status).toBe("cancelled");
  });

  it("false when there is no partner to end", async () => {
    expect(await cascadeEnding(admin, { releaseHold: true, cascadeTo: null }, "cancelled")).toBe(false);
    expect(shared.db.log.filter((q) => q.op === "update")).toEqual([]);
  });

  it("false when the update errors, and the partner is left as it was", async () => {
    shared.db.faults.push({
      table: "mp_config_responses",
      op: "update",
      error: { code: "55P03", message: "lock timeout" },
      when: cascadeUpdate,
    });
    expect(await cascadeEnding(admin, plan, "cancelled")).toBe(false);
    expect(partner()?.status).toBe("assigned");
    expect(console.error).toHaveBeenCalledWith("Paired build cascade failed", "b", expect.objectContaining({ code: "55P03" }));
  });

  it("false when the partner already moved on, so the update matched no row", async () => {
    partner()!.status = "cancelled";
    const direct = await shared.fakeAdmin
      .from("mp_config_responses")
      .update({ status: "cancelled" })
      .eq("id", "b")
      .in("status", ["held", "assigned"])
      .select("id");
    expect(direct).toMatchObject({ data: [], error: null });
    expect(await cascadeEnding(admin, plan, "cancelled")).toBe(false);
  });

  it("keeps the update itself: the partner's id, its live statuses and the new status", async () => {
    await cascadeEnding(admin, plan, "declined");
    expect(shared.db.log.filter((q) => q.op === "update")).toEqual([
      { table: "mp_config_responses", op: "update", filters: ["id=eq.b", "status=in.(held,assigned)"], patch: { status: "declined" } },
    ]);
  });
});
