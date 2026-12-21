import { describe, expect, it } from "vitest";
import { orderJourney, type JourneyOrder } from "../order-journey";

const SHIP_TO = { recipient: "A", line1: "1 Road" };
const COLLECT = { recipient: "A", collect_location: { id: "loc", name: "Studio" } };

function order(over: Partial<JourneyOrder>): JourneyOrder {
  return { status: "pending", shipping_address: SHIP_TO, created_at: "2026-12-01T00:00:00Z", ...over };
}

function states(o: JourneyOrder): string {
  return orderJourney(o)
    .steps.map((s) => `${s.status}:${s.state}`)
    .join(" ");
}

describe("orderJourney", () => {
  it("starts at pending and ends at delivered", () => {
    const { steps } = orderJourney(order({}));
    expect(steps.filter((s) => s.marker === "start").map((s) => s.status)).toEqual(["pending"]);
    expect(steps.filter((s) => s.marker === "final").map((s) => s.status)).toEqual(["delivered"]);
    expect(steps[0].status).toBe("pending");
    expect(steps[steps.length - 1].status).toBe("delivered");
  });

  it("marks earlier stages done, the status current and later ones upcoming", () => {
    expect(states(order({ status: "processing", paid_at: "2026-12-02T00:00:00Z" }))).toBe(
      "pending:done confirmed:done processing:current shipped:upcoming delivered:upcoming",
    );
  });

  it("says a free order is confirmed without being a sale", () => {
    const hint = (o: JourneyOrder) => orderJourney(o).steps.find((s) => s.status === "confirmed")!.hint;
    expect(hint(order({ status: "confirmed", paid_at: "2026-12-02T00:00:00Z", payment_method: "stripe" }))).toBe(
      "Paid. This is when it counts as a sale.",
    );
    expect(hint(order({ status: "confirmed", paid_at: "2026-12-02T00:00:00Z", payment_method: "free" }))).toBe(
      "Free, so nothing was paid and it is not a sale.",
    );
  });

  it("is complete only at delivered", () => {
    expect(orderJourney(order({ status: "shipped" })).complete).toBe(false);
    const done = orderJourney(order({ status: "delivered", delivered_at: "2026-12-05T00:00:00Z" }));
    expect(done.complete).toBe(true);
    expect(done.exit).toBeNull();
  });

  it("leaves Shipped out of a self-collect order", () => {
    expect(states(order({ status: "confirmed", shipping_address: COLLECT }))).toBe(
      "pending:done confirmed:current processing:upcoming delivered:upcoming",
    );
  });

  it("keeps Shipped when a self-collect order was set to it by hand", () => {
    expect(states(order({ status: "shipped", shipping_address: COLLECT }))).toContain("shipped:current");
  });

  it("shows a cancelled unpaid order as leaving after Pending with the rest never reached", () => {
    const j = orderJourney(order({ status: "cancelled" }));
    expect(j.exit).toMatchObject({ status: "cancelled", ended: true, afterStatus: "pending" });
    expect(states(order({ status: "cancelled" }))).toBe(
      "pending:done confirmed:not_reached processing:not_reached shipped:not_reached delivered:not_reached",
    );
    expect(j.complete).toBe(false);
  });

  it("shows a refund after delivery as leaving after Delivered, not as complete", () => {
    const j = orderJourney(
      order({ status: "refunded", paid_at: "2026-12-02T00:00:00Z", delivered_at: "2026-12-05T00:00:00Z" }),
    );
    expect(j.exit).toMatchObject({ status: "refunded", ended: true, afterStatus: "delivered" });
    expect(j.complete).toBe(false);
    expect(j.steps.every((s) => s.state === "done")).toBe(true);
  });

  it("keeps later stages upcoming on a partial refund, which does not end the journey", () => {
    const o = order({ status: "partially_refunded", paid_at: "2026-12-02T00:00:00Z" });
    expect(orderJourney(o).exit).toMatchObject({ ended: false, afterStatus: "confirmed" });
    expect(states(o)).toBe("pending:done confirmed:done processing:upcoming shipped:upcoming delivered:upcoming");
  });

  it("is complete when a partial refund follows delivery", () => {
    const j = orderJourney(
      order({ status: "partially_refunded", paid_at: "2026-12-02T00:00:00Z", delivered_at: "2026-12-05T00:00:00Z" }),
    );
    expect(j.complete).toBe(true);
  });

  it("shows a failed payment as ending the journey after Pending with the rest never reached", () => {
    const o = order({ status: "payment_failed" });
    expect(orderJourney(o).exit).toMatchObject({ status: "payment_failed", ended: true, afterStatus: "pending" });
    expect(states(o)).toBe(
      "pending:done confirmed:not_reached processing:not_reached shipped:not_reached delivered:not_reached",
    );
    expect(orderJourney(o).complete).toBe(false);
  });

  it("keeps later stages upcoming on a dispute before delivery, which does not end the journey", () => {
    const o = order({ status: "disputed", paid_at: "2026-12-02T00:00:00Z" });
    expect(orderJourney(o).exit).toMatchObject({ status: "disputed", ended: false, afterStatus: "confirmed" });
    expect(states(o)).toBe("pending:done confirmed:done processing:upcoming shipped:upcoming delivered:upcoming");
  });

  it("is never complete while a delivered order is disputed", () => {
    const j = orderJourney(
      order({ status: "disputed", paid_at: "2026-12-02T00:00:00Z", delivered_at: "2026-12-05T00:00:00Z" }),
    );
    expect(j.exit).toMatchObject({ ended: false, afterStatus: "delivered" });
    expect(j.complete).toBe(false);
  });

  it("dates only the stages reached", () => {
    const { steps } = orderJourney(
      order({ status: "confirmed", paid_at: "2026-12-02T00:00:00Z", delivered_at: null }),
    );
    expect(steps.map((s) => s.at)).toEqual(["2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z", null, null, null]);
  });
});
