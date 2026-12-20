import { describe, expect, it } from "vitest";
import { QUEUE_COLUMNS } from "@/lib/results/admin/responses-list";
import type { PaidInStoreFacts } from "@/lib/results/paid-in-store-rules";

const OFFER_READS = {
  id: true,
  paired_build_id: true,
  product_type: true,
  suggested_size: true,
  suggested_tier: true,
  suggested_length: true,
  assigned_size: true,
  assigned_tier: true,
  assigned_length: true,
  status: true,
  source: true,
  attribution_source: true,
  payment_intent_id: true,
  created_at: true,
  order_id: true,
  topup_paid_at: true,
  authorized_amount: true,
  assigned_at: true,
  data: true,
} satisfies Record<keyof PaidInStoreFacts, true>;

describe("the Results and Customer page queue columns", () => {
  it("load every field the Record in-store payment offer reads", () => {
    const loaded = new Set(QUEUE_COLUMNS.split(","));
    expect(Object.keys(OFFER_READS).filter((column) => !loaded.has(column))).toEqual([]);
  });
});

describe("the server's record-as-paid read", () => {
  it("loads every field the offer reads, so the server refuses what the menu hides", async () => {
    const { RESULT_COLUMNS } = await import("@/lib/results/customer-link-rows");
    const loaded = new Set(RESULT_COLUMNS.split(",").map((c) => c.trim()));
    expect(Object.keys(OFFER_READS).filter((column) => !loaded.has(column))).toEqual([]);
  });
});
