import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: vi.fn() }));

const { moneyNote } = await import("../readjustments");

describe("re-adjustment timeline money note", () => {
  it("says a fee is due at the visit, not paid, when nothing was paid online", () => {
    expect(moneyNote({ complimentary: false, fee_amount: "30.00", fee_order_id: null })).toBe(" (SGD 30.00 due at the visit)");
  });
  it("keeps paid-online and complimentary bookings as they were", () => {
    expect(moneyNote({ complimentary: false, fee_amount: 30, fee_order_id: "ord-1" })).toBe(" (SGD 30.00 paid online)");
    expect(moneyNote({ complimentary: true, fee_amount: 0, fee_order_id: null })).toBe(" (complimentary)");
    expect(moneyNote({ complimentary: false, fee_amount: 0, fee_order_id: null })).toBe("");
  });
});
