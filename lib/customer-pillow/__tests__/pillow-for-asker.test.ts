import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import type { Customer } from "@/lib/types/ecommerce";

import { loadPillowForAsker } from "../pillow-for-asker";

type Row = Record<string, unknown>;

function fakeAdmin(tables: Record<string, Row[]>) {
  const read: string[] = [];
  const admin = {
    from: (table: string) => {
      read.push(table);
      const filters: ((r: Row) => boolean)[] = [];
      const b = {
        select: () => b,
        order: () => b,
        eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
        is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
        in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
        then: (res: (v: unknown) => unknown) =>
          Promise.resolve({ data: (tables[table] ?? []).filter((r) => filters.every((f) => f(r))), error: null }).then(res),
      };
      return b;
    },
  };
  return { admin: admin as unknown as SupabaseClient, read };
}

const jamie = { id: "cust-1", first_name: "Jamie", last_name: "Tan" } as Customer;

describe("loadPillowForAsker: who is asked Pillow for", () => {
  it("asks a signed-in Customer who has no pillow and no names yet", async () => {
    const { admin, read } = fakeAdmin({});
    expect(await loadPillowForAsker(admin, jamie)).toEqual({ name: "Jamie Tan", sleepers: [] });
    expect(read).not.toContain("customer_pillows");
    expect(read).not.toContain("customer_purchase_lines");
  });

  it("does not ask a guest", async () => {
    const { admin, read } = fakeAdmin({});
    expect(await loadPillowForAsker(admin, null)).toBeNull();
    expect(read).toEqual([]);
  });

  it("still asks when the names cannot be read", async () => {
    const admin = {
      from: () => {
        throw new Error("connection reset");
      },
    } as unknown as SupabaseClient;
    expect(await loadPillowForAsker(admin, jamie)).toEqual({ name: "Jamie Tan", sleepers: [] });
  });

  it("offers each person's latest answers, from a Result or a Fitting record", async () => {
    const { admin } = fakeAdmin({
      customer_sleepers: [
        { id: "s-mum", customer_id: "cust-1", name: "Mum" },
        { id: "s-kai", customer_id: "cust-1", name: "Kai" },
        { id: "s-other", customer_id: "cust-2", name: "Mum" },
      ],
      order_item_sleepers: [
        { order_item_id: "oi-1", sleeper_id: "s-mum", removed_at: null },
        { order_item_id: "oi-2", sleeper_id: "s-kai", removed_at: "2026-12-01T00:00:00Z" },
      ],
      order_items: [
        { id: "oi-1", customization_snapshot: { result_id: "r-1" } },
        { id: "oi-2", customization_snapshot: { result_id: "r-2" } },
      ],
      mp_config_responses: [
        {
          id: "r-1",
          created_at: "2026-03-01T00:00:00Z",
          data: { name: "Mum", pillowFor: "other", sleeperId: "s-mum", gender: "female", shoulderLength: "40", usesBolster: "no" },
        },
        { id: "r-2", created_at: "2026-11-01T00:00:00Z", data: { name: "Kai", gender: "male" } },
      ],
      customer_fittings: [
        { id: "f-old", customer_id: "cust-1", sleeper_id: "s-mum", fitted_at: "2025-01-01T00:00:00Z", shoulder_length_in: 15 },
        {
          id: "f-kai",
          customer_id: "cust-1",
          sleeper_id: "s-kai",
          fitted_at: "2026-06-01T00:00:00Z",
          shoulder_length_in: 17,
          neck_to_back_in: null,
          head_to_back_in: "4",
          neck_length_in: 0,
          ear_discomfort_side_sleep: true,
          acid_reflux: false,
          uses_bolster: null,
        },
      ],
    });
    const asked = await loadPillowForAsker(admin, jamie);
    expect(asked?.sleepers.map((s) => s.name)).toEqual(["Mum", "Kai"]);
    const [mum, kai] = asked!.sleepers;
    expect(mum.earlier).toEqual({
      from: "2026-03-01T00:00:00Z",
      on: "1 March 2026",
      answers: { gender: "female", shoulderLength: "40", usesBolster: "no" },
    });
    expect(kai.earlier).toEqual({
      from: "2026-06-01T00:00:00Z",
      on: "1 June 2026",
      answers: { shoulderLength: "43.18", headToBack: "10.16", earDiscomfortSideSleep: "yes", acidReflux: "no" },
    });
  });
});
