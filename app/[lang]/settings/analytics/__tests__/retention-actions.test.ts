import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { lifecycleSummary } from "@/lib/crm/lifecycle-summary";

const h = vi.hoisted(() => ({ permissions: [] as string[], reads: 0 }));

vi.mock("@/lib/auth/admin", () => ({
  assertAdmin: vi.fn(async (permission: string) => {
    if (!h.permissions.includes(permission)) throw new Error("You don't have permission to change this");
    return { email: "owner@example.com" };
  }),
}));
vi.mock("@/lib/crm/lifecycle-summary-server", () => ({
  getLifecycleSummary: vi.fn(async () => {
    h.reads++;
    return lifecycleSummary([{ stage: "lead", detail: null, undated: false, customers: 3 }]);
  }),
}));
vi.mock("@/lib/crm/returning-customers-server", () => ({
  getReturningCustomers: vi.fn(async () => {
    h.reads++;
    return null;
  }),
}));

const { getRetention } = await import("../retention-actions");

describe("the Retention action", () => {
  beforeEach(() => {
    h.permissions = [];
    h.reads = 0;
  });

  it("checks the Analytics permission before anything else", () => {
    const source = readFileSync(new URL("../retention-actions.ts", import.meta.url), "utf8");
    const actions = [...source.matchAll(/export async function (\w+).*\{\n\s*(.*)/g)];
    expect(actions.map((m) => m[1])).toEqual(["getRetention"]);
    for (const [, name, first] of actions) expect({ name, first }).toEqual({ name, first: 'await assertAdmin("analytics");' });
  });

  it("refuses a caller without Analytics, even one with Customers, and reads nothing", async () => {
    h.permissions = ["customers", "customers-edit"];
    await expect(getRetention()).rejects.toThrow("You don't have permission to change this");
    expect(h.reads).toBe(0);
  });

  it("returns both parts to a caller with Analytics, passing a failed part on as null", async () => {
    h.permissions = ["analytics"];
    const out = await getRetention();
    expect(out.lifecycle?.total).toBe(3);
    expect(out.returning).toBeNull();
    expect(h.reads).toBe(2);
  });
});
