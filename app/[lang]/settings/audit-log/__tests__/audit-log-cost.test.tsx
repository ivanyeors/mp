import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { permissionsForRoleRow, type Permission } from "@/lib/auth/permissions";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({ permissions: new Set<string>(), rows: [] as Row[] }));

vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: vi.fn(async (permission: string) => {
    if (!h.permissions.has(permission)) throw new Error(`REDIRECT /settings?denied=${permission}`);
    return { userId: "u1", email: "ops@example.com", permissions: h.permissions };
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      const answer = async () => ({ data: table === "admin_audit_log" ? structuredClone(h.rows) : [], error: null });
      const q = {
        select: () => q,
        in: () => q,
        order: () => q,
        limit: answer,
        then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => answer().then(resolve, reject),
      };
      return q;
    },
  }),
}));

const { default: AuditLogPage } = await import("../page");

const at = "2026-12-20T02:00:00Z";
const PUSH_FROM_INVENTORY: Row = {
  id: "a1",
  actor_email: "manager@example.com",
  action: "product.push_from_inventory",
  entity_type: "product",
  entity_id: "p1",
  before: null,
  after: { item_ids: [11, 12], prices: [{ item_id: 11, cost_cents: 1250, msrp_cents: 3900 }], added: 1 },
  created_at: at,
};
const SERVICE_FEES: Row = {
  id: "a2",
  actor_email: "manager@example.com",
  action: "costings.service_fees_update",
  entity_type: "service_prices",
  entity_id: null,
  before: { services: { measurement_premium: { msrp: 80, costPrice: 17.25, currency: "SGD" } }, readjustmentPolicy: null },
  after: { services: { measurement_premium: { msrp: 85, costPrice: 18.75, currency: "SGD" } }, readjustmentPolicy: null },
  created_at: at,
};
const SHIPMENT: Row = {
  id: "a3",
  actor_email: "ops@example.com",
  action: "order.easyship_label",
  entity_type: "order",
  entity_id: "o1",
  before: null,
  after: { carrier_cost: 6.4 },
  created_at: at,
};

const AUDITOR: Permission[] = ["audit-log", "orders"];
const signInWith = (permissions: Iterable<string>) => {
  h.permissions = new Set(permissions);
};
const render = async () =>
  renderToStaticMarkup(
    (await AuditLogPage({ params: Promise.resolve({ lang: "en-US" }), searchParams: Promise.resolve({}) })) as ReactElement,
  );

beforeEach(() => {
  h.rows = [PUSH_FROM_INVENTORY, SERVICE_FEES, SHIPMENT];
});

describe("Audit log for a role with audit-log but not costings", () => {
  beforeEach(() => signInWith(AUDITOR));

  it("shows no cost price in any change, the Add from Inventory push or the service fees", async () => {
    const html = await render();
    expect(html).toContain("product.push_from_inventory");
    expect(html).toContain("costings.service_fees_update");
    for (const hidden of ["cost_cents", "1250", "costPrice", "17.25", "18.75"]) expect(html).not.toContain(hidden);
  });

  it("still shows the MSRP and everything else that changed", async () => {
    const html = await render();
    expect(html).toContain("msrp_cents");
    expect(html).toContain("3900");
    expect(html).toContain("&quot;msrp&quot;: 85");
    expect(html).toContain("carrier_cost");
    expect(html).toContain("6.4");
  });
});

describe("Audit log for a role with costings, as before", () => {
  it.each([
    ["Owner", permissionsForRoleRow({ grants_all: true, permissions: [] })],
    ["a custom role with audit-log and costings", [...AUDITOR, "costings"]],
  ])("%s sees every cost that changed", async (_who, permissions) => {
    signInWith(permissions);
    const html = await render();
    for (const shown of ["cost_cents", "1250", "costPrice", "17.25", "18.75"]) expect(html).toContain(shown);
  });
});
