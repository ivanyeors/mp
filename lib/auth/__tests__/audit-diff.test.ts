import { describe, expect, it } from "vitest";
import { auditWithoutCost, entityTypesFor, permissionDiff } from "@/lib/auth/audit-diff";

describe("auditWithoutCost", () => {
  it.each([
    "cost",
    "cost_price",
    "costPrice",
    "cost_cents",
    "costCents",
    "costPriceCents",
    "unit_cost",
    "total_cost",
    "cogs",
    "gross_margin",
    "grossMargin",
    "margin",
    "margin_pct",
  ])("drops %s, however deep it is", (key) => {
    const snapshot = { prices: [{ item_id: 1, msrp_cents: 3900, [key]: 1250 }], nested: { deeper: { [key]: 7 } } };
    expect(auditWithoutCost(snapshot)).toEqual({ prices: [{ item_id: 1, msrp_cents: 3900 }], nested: { deeper: {} } });
  });

  it("keeps what is not cost price: MSRP, shipping and courier charges, AI spend, points", () => {
    const snapshot = {
      msrp: 85,
      compare_at_price: 99,
      carrier_cost: 6.4,
      quoted_carrier_cost: 7,
      shipping_cost: 5,
      max_cost_usd: 20,
      costs: [{ at: 100, points: 500 }],
    };
    expect(auditWithoutCost(snapshot)).toEqual(snapshot);
  });

  it("leaves null, strings, numbers and permission lists as they are", () => {
    expect(auditWithoutCost(null)).toBeNull();
    expect(auditWithoutCost("cost")).toBe("cost");
    expect(auditWithoutCost(12)).toBe(12);
    expect(auditWithoutCost({ permissions: ["costings", "inventory"] })).toEqual({ permissions: ["costings", "inventory"] });
  });
});

describe("permissionDiff", () => {
  it("names added and removed pages by label", () => {
    expect(permissionDiff({ permissions: ["orders", "faq"] }, { permissions: ["faq", "media", "page-builder"] })).toEqual([
      { field: "permissions", added: ["Media", "Page Builder"], removed: ["Orders"] },
    ]);
  });

  it("treats a missing side as empty (create / delete)", () => {
    expect(permissionDiff(null, { permissions: ["orders"] })).toEqual([
      { field: "permissions", added: ["Orders"], removed: [] },
    ]);
    expect(permissionDiff({ actions: ["telegram.shop-review-moderate"] }, null)).toEqual([
      { field: "actions", added: [], removed: ["Moderate shop reviews"] },
    ]);
  });

  it("keeps an unknown key readable as itself, and returns null without arrays", () => {
    expect(permissionDiff({ permissions: ["retired"] }, { permissions: [] })?.[0].removed).toEqual(["retired"]);
    expect(permissionDiff({ status: "active" }, { status: "deactivated" })).toBeNull();
  });
});

describe("entityTypesFor", () => {
  it("covers the pre-ADR-0023 names, so a chip shows the whole history", () => {
    expect(entityTypesFor("member")).toEqual(["member", "admin_user"]);
    expect(entityTypesFor("telegram_link")).toEqual(["telegram_link", "telegram_operator"]);
    expect(entityTypesFor("role")).toEqual(["role"]);
  });

  it("ignores an unknown chip", () => {
    expect(entityTypesFor("orders")).toBeNull();
    expect(entityTypesFor(undefined)).toBeNull();
  });
});
