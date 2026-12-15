import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NAME_PILLOW_REFUSED_STATUSES, namePillowEarn } from "../name-pillow";
import { POINTS_DEFAULTS } from "../settings";

const MIGRATION = readFileSync(join(process.cwd(), "supabase/migrations/20261215120000_points_pillow_named.sql"), "utf8").replace(
  /--.*$/gm,
  "",
);

describe("namePillowEarn: the amount beside Who is this for?", () => {
  const on = { ...POINTS_DEFAULTS, enabled: true };
  const anyone = { partner: false, selfPurchase: false, orderStatus: "delivered" };

  it("is the saved amount while Points are on", () => {
    expect(namePillowEarn(on, anyone)).toBe(10);
    expect(namePillowEarn({ ...on, namePillow: 25 }, { ...anyone, orderStatus: "partially_refunded" })).toBe(25);
  });

  it("is hidden when Points are off, the amount is 0, for a partner and on a partner's self-purchase", () => {
    expect(namePillowEarn(POINTS_DEFAULTS, anyone)).toBeNull();
    expect(namePillowEarn({ ...on, namePillow: 0 }, anyone)).toBeNull();
    expect(namePillowEarn(on, { ...anyone, partner: true })).toBeNull();
    expect(namePillowEarn(on, { ...anyone, selfPurchase: true })).toBeNull();
  });

  it("is hidden on every Order status the grant refuses, a disputed one included, and on an unknown Order", () => {
    for (const status of NAME_PILLOW_REFUSED_STATUSES) expect(namePillowEarn(on, { ...anyone, orderStatus: status }), status).toBeNull();
    expect(namePillowEarn(on, { ...anyone, orderStatus: null })).toBeNull();
  });

  it("refuses the same statuses as grant_pillow_named_points", () => {
    const m = /v_line\.status in \(([^)]*)\)/.exec(MIGRATION);
    expect(m).not.toBeNull();
    const sql = [...m![1]!.matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
    expect(new Set(NAME_PILLOW_REFUSED_STATUSES)).toEqual(new Set(sql));
    expect(NAME_PILLOW_REFUSED_STATUSES).toContain("disputed");
  });
});
