import { describe, expect, it } from "vitest";
import { QUEUE_COLUMNS } from "@/lib/results/admin/responses-list";
import type { PaidInStoreFacts } from "@/lib/results/paid-in-store-rules";

const OFFER_READS = {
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
