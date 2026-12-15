import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: vi.fn() }));

const { moneyNote } = await import("../readjustments");

const due = { complimentary: false, fee_amount: "30.00", fee_order_id: null };
const online = { complimentary: false, fee_amount: 30, fee_order_id: "ord-1" };

describe("re-adjustment timeline money note", () => {
  it("says a fee is due at the visit only while the visit is booked, attended or a no-show", () => {
    for (const status of ["booked", "attended", "no_show"]) {
      expect(moneyNote({ ...due, status })).toBe(" (SGD 30.00 due at the visit)");
    }
    for (const status of ["cancelled", "expired"]) {
      expect(moneyNote({ ...due, status })).toBe("");
    }
  });

  it("says paid online only for statuses that mean the fee Order was paid", () => {
    for (const status of ["booked", "attended", "no_show", "needs_reschedule", "cancelled"]) {
      expect(moneyNote({ ...online, status })).toBe(" (SGD 30.00 paid online)");
    }
    for (const status of ["expired", "awaiting_payment"]) {
      expect(moneyNote({ ...online, status })).toBe("");
    }
  });

  it("keeps complimentary and no-fee bookings as they were", () => {
    expect(moneyNote({ complimentary: true, fee_amount: 0, fee_order_id: null, status: "booked" })).toBe(" (complimentary)");
    expect(moneyNote({ complimentary: false, fee_amount: 0, fee_order_id: null, status: "booked" })).toBe("");
  });
});
