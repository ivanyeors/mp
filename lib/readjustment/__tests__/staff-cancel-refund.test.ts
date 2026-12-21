import { describe, expect, it } from "vitest";
import { STAFF_ACTIONS } from "@/lib/readjustment/lifecycle";
import { cancellationRefund, staffCancelMayRefund } from "@/lib/readjustment/refund";

const STATUSES = ["awaiting_payment", "booked", "attended", "no_show", "cancelled", "expired", "needs_reschedule"];
const START = "2026-11-25T02:00:00.000Z";
const NOWS = [
  "2026-11-20T02:00:00.000Z",
  "2026-11-24T18:00:00.000Z",
  "2026-11-25T01:00:00.000Z",
  "2026-11-25T02:00:00.000Z",
  "2026-11-26T02:00:00.000Z",
].map((t) => new Date(t));
const BOOKINGS = [false, true].flatMap((complimentary) =>
  [null, "fee-order-1"].map((fee_order_id) => ({ complimentary, fee_order_id, start_at: START })),
);

describe("staffCancelMayRefund: when a Staff cancel needs Refund money", () => {
  it("is true for every booking a Staff cancel can refund, at any time before or after the visit", () => {
    const refunds: string[] = [];
    for (const status of STATUSES) {
      for (const booking of BOOKINGS) {
        for (const now of NOWS) {
          if (cancellationRefund(booking, status, "staff", now) !== "refund") continue;
          refunds.push(`${status} ${booking.complimentary} ${booking.fee_order_id} ${now.toISOString()}`);
          expect(staffCancelMayRefund(booking, status), refunds.at(-1)).toBe(true);
        }
      }
    }
    expect(refunds.length).toBeGreaterThan(0);
  });

  it("covers the calendar cancel too, which refunds bookings it moves from booked", () => {
    expect(staffCancelMayRefund({ complimentary: false, fee_order_id: "fee-order-1" }, "booked")).toBe(true);
  });

  it("is false for a free visit, one with no fee Order, and a cancel that never refunds", () => {
    expect(staffCancelMayRefund({ complimentary: true, fee_order_id: "fee-order-1" }, "booked")).toBe(false);
    expect(staffCancelMayRefund({ complimentary: false, fee_order_id: null }, "needs_reschedule")).toBe(false);
    for (const status of STAFF_ACTIONS.cancel.from.filter((s) => s !== "booked" && s !== "needs_reschedule")) {
      expect(staffCancelMayRefund({ complimentary: false, fee_order_id: "fee-order-1" }, status), status).toBe(false);
    }
  });

  it("asks for Refund money on a paid booked visit already past, which the cancel no longer refunds", () => {
    const past = new Date("2026-11-26T02:00:00.000Z");
    const booking = { complimentary: false, fee_order_id: "fee-order-1", start_at: START };
    expect(cancellationRefund(booking, "booked", "staff", past)).toBe("nothing");
    expect(staffCancelMayRefund(booking, "booked")).toBe(true);
  });
});
