import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { listResultFittings, resultFittingView, type PaidResultRow } from "../result-fittings";

const LINE = { orderId: "o-1", orderItemId: "i-1", orderNumber: "MP1042" };

const paid = (over: Partial<PaidResultRow> = {}): PaidResultRow => ({
  id: "0e000000-0000-4000-8000-00000000a001",
  created_at: "2026-11-20T04:00:00.000Z",
  data: {
    name: "Mei Tan",
    shoulderLength: "45.72",
    neckToBack: "6.35",
    headToBack: "-2.54",
    neckLength: "",
    gender: "female",
    ageGroup: "35-44",
    bloodPressureLevel: "high-blood",
    bedFirmness: "medium-soft",
    earDiscomfortSideSleep: "yes",
    acidReflux: "no",
    usesBolster: "",
    sleepPainAreas: ["neck", "shoulder"],
    sleepPositionType: ["side", "back"],
    notes: "  Likes it low.  ",
  },
  assigned_size: "m",
  suggested_size: "S",
  measured_by_type: "staff",
  measured_by_staff_id: "s-1",
  ...over,
});

describe("resultFittingView", () => {
  it("reads a paid Result's centimetres as inches, the way every fitting is shown", () => {
    const view = resultFittingView(paid(), LINE, new Map([["s-1", "Sophie"]]))!;
    expect(view.shoulderLengthIn).toBe(18);
    expect(view.neckToBackIn).toBe(2.5);
    expect(view.headToBackIn).toBe(-1);
    expect(view.neckLengthIn).toBeNull();
  });

  it("shows each answer by the questionnaire's label, as a Staff-recorded fitting stores it", () => {
    const view = resultFittingView(paid(), LINE, new Map([["s-1", "Sophie"]]))!;
    expect(view).toMatchObject({
      source: "result",
      id: "0e000000-0000-4000-8000-00000000a001",
      fittedAt: "2026-11-20T04:00:00.000Z",
      orderId: "o-1",
      orderItemId: "i-1",
      orderNumber: "MP1042",
      recommendedSize: "M",
      gender: "Female",
      ageGroup: "35–44",
      bloodPressure: "High Blood",
      bedFirmness: "Medium Soft",
      earDiscomfortSideSleep: true,
      acidReflux: false,
      usesBolster: null,
      sleepSymptoms: ["Neck pain", "Shoulder pain"],
      sleeperType: "Side Sleeper, Back Sleeper",
      servicedBy: "Sophie",
      notes: "Likes it low.",
      configurationType: null,
      otherAnswers: [],
    });
  });

  it("names who measured only when Staff did", () => {
    expect(resultFittingView(paid({ measured_by_type: "by_user", measured_by_staff_id: null }), LINE, new Map())!.servicedBy).toBeNull();
  });

  it("falls back to the suggested size, and keeps an answer it has no label for as typed", () => {
    const view = resultFittingView(
      paid({ assigned_size: null, data: { shoulderLength: "40", bedFirmness: "medium" } }),
      LINE,
      new Map(),
    )!;
    expect(view.recommendedSize).toBe("S");
    expect(view.bedFirmness).toBe("medium");
  });

  it("is nothing when the Result holds no measurement or answer", () => {
    expect(resultFittingView(paid({ data: { name: "Mei Tan" } }), LINE, new Map())).toBeNull();
    expect(resultFittingView(paid({ data: null }), LINE, new Map())).toBeNull();
  });
});

type Row = Record<string, unknown>;

function fakeDb(tables: Record<string, Row[]>): SupabaseClient {
  return {
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          rows = rows.filter((r) => r[column] === value);
          return query;
        },
        in: (column: string, values: unknown[]) => {
          rows = rows.filter((r) => values.includes(r[column]));
          return query;
        },
        then: (resolve: (v: { data: Row[]; error: null }) => unknown) => resolve({ data: rows, error: null }),
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

const RESULT_A = "0e000000-0000-4000-8000-00000000a001";
const RESULT_B = "0e000000-0000-4000-8000-00000000a002";
const RESULT_BOLSTER = "0e000000-0000-4000-8000-00000000a003";
const RESULT_OTHER_CUSTOMER = "0e000000-0000-4000-8000-00000000a004";

describe("listResultFittings", () => {
  const db = fakeDb({
    customer_purchase_lines: [
      { customer_id: "c-1", order_id: "o-1", order_item_id: "i-1", product_type: "pillow" },
      { customer_id: "c-1", order_id: "o-2", order_item_id: "i-2", product_type: "pillow" },
      { customer_id: "c-1", order_id: "o-2", order_item_id: "i-3", product_type: "bolster" },
      { customer_id: "c-1", order_id: "o-3", order_item_id: "i-4", product_type: "pillow" },
      { customer_id: "c-2", order_id: "o-9", order_item_id: "i-9", product_type: "pillow" },
    ],
    order_items: [
      { id: "i-1", customization_snapshot: { product_type: "pillow", result_id: RESULT_A } },
      { id: "i-2", customization_snapshot: { product_type: "pillow", result_id: RESULT_B } },
      { id: "i-3", customization_snapshot: { product_type: "bolster", result_id: RESULT_BOLSTER } },
      { id: "i-4", customization_snapshot: { product_type: "pillow" } },
      { id: "i-9", customization_snapshot: { product_type: "pillow", result_id: RESULT_OTHER_CUSTOMER } },
    ],
    orders: [
      { id: "o-1", order_number: "MP1001" },
      { id: "o-2", order_number: "MP1002" },
      { id: "o-3", order_number: "MP1003" },
    ],
    mp_config_responses: [
      paid({ id: RESULT_A, created_at: "2026-10-01T04:00:00.000Z" }),
      paid({ id: RESULT_B, created_at: "2026-12-01T04:00:00.000Z", measured_by_type: "by_user", measured_by_staff_id: null }),
      paid({ id: RESULT_BOLSTER, data: { shoulderLength: "40" } }),
      paid({ id: RESULT_OTHER_CUSTOMER }),
    ],
    mp_staff: [{ id: "s-1", name: "Sophie" }],
  });

  it("lists the measurements of each paid pillow Result on this customer's orders, newest first", async () => {
    const list = await listResultFittings(db, "c-1");
    expect(list.map((f) => [f.id, f.orderNumber, f.servicedBy])).toEqual([
      [RESULT_B, "MP1002", null],
      [RESULT_A, "MP1001", "Sophie"],
    ]);
    expect(list[0].shoulderLengthIn).toBe(18);
  });

  it("is empty for a customer with no paid Result", async () => {
    expect(await listResultFittings(db, "c-3")).toEqual([]);
  });
});
