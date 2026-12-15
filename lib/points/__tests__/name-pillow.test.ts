import { describe, expect, it } from "vitest";
import { namePillowEarn } from "../name-pillow";
import { POINTS_DEFAULTS } from "../settings";

describe("namePillowEarn: the amount beside Who is this for?", () => {
  const on = { ...POINTS_DEFAULTS, enabled: true };
  const anyone = { partner: false, selfPurchase: false };

  it("is the saved amount while Points are on", () => {
    expect(namePillowEarn(on, anyone)).toBe(10);
    expect(namePillowEarn({ ...on, namePillow: 25 }, anyone)).toBe(25);
  });

  it("is hidden when Points are off, the amount is 0, for a partner and on a partner's self-purchase", () => {
    expect(namePillowEarn(POINTS_DEFAULTS, anyone)).toBeNull();
    expect(namePillowEarn({ ...on, namePillow: 0 }, anyone)).toBeNull();
    expect(namePillowEarn(on, { partner: true, selfPurchase: false })).toBeNull();
    expect(namePillowEarn(on, { partner: false, selfPurchase: true })).toBeNull();
  });
});
