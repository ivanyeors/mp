import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STATUSES_THAT_NEVER_EARN, latestPendingPointsView, whyNotPendingPoints } from "./earns-points";

const view = latestPendingPointsView();

describe("Pending points: the rule the path tests hold each paid Order to is the view's own", () => {
  it("leaves out exactly the statuses the helper names", () => {
    const listed = view.match(/o\.status::text not in \(([^)]*)\)/)?.[1];
    expect(listed?.split(",").map((s) => s.trim().replace(/'/g, ""))).toEqual([...STATUSES_THAT_NEVER_EARN]);
  });

  it("asks for a Customer, a payment, no partner self-purchase and a positive base, as the helper does", () => {
    expect(view).toContain("o.customer_id is not null");
    expect(view).toContain("o.paid_at is not null");
    expect(view).toContain("o.self_purchase_partner_id is null");
    expect(view).toContain("greatest(o.subtotal - o.discount_amount - coalesce(o.amount_refunded, 0), 0) as base");
    expect(view).toContain("not is_partner_customer(o.customer_id)");
  });

  it("does not tell a customisation Order from a shop Order: no source, payment method or Result in the rule", () => {
    expect(view).not.toMatch(/customization_snapshot|mp_config_responses|payment_method|payment_reference|order_payment_links|hand_over_on_payment|source/);
  });

  it("the daily job pays from the same view, with no second rule", () => {
    const earning = readFileSync(join(process.cwd(), "supabase/migrations/20261021130000_points_earning.sql"), "utf8");
    expect(earning).toMatch(/from points_order_candidates c\s+where c\.order_id = any \(v_ids\)\s+and c\.release_at <= p_now/);
  });
});

describe("whyNotPendingPoints", () => {
  const paid = { customer_id: "c1", paid_at: "2026-12-01T00:00:00Z", status: "confirmed", subtotal: 300, discount_amount: 30 };

  it("passes a paid Order of the buyer's", () => {
    expect(whyNotPendingPoints(paid, "c1")).toEqual([]);
    expect(whyNotPendingPoints({ ...paid, status: "delivered" }, "c1")).toEqual([]);
  });

  it.each([
    ["another Customer (a Staff member's own account)", { customer_id: "staff-c" }],
    ["no Customer", { customer_id: null }],
    ["unpaid", { paid_at: null }],
    ["still pending", { status: "pending" }],
    ["cancelled", { status: "cancelled" }],
    ["a partner's self-purchase", { self_purchase_partner_id: "p1" }],
    ["paid wholly by discount", { discount_amount: 300 }],
  ])("fails %s", (_name, change) => {
    expect(whyNotPendingPoints({ ...paid, ...change }, "c1")).not.toEqual([]);
  });
});
