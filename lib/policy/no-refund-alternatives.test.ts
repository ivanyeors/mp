import { describe, expect, it } from "vitest";
import { alternativesWindowEnd, CUSTOMER_RETURN_RESOLUTIONS, noRefundAlternatives } from "./no-refund-alternatives";

describe("no-refund alternatives", () => {
  it("offers Mpillow Basic an upgrade at the price difference or a re-adjustment", () => {
    const options = noRefundAlternatives({ productType: "pillow", tier: "basic" });
    expect(options.map((o) => o.action)).toEqual(["upgrade", "readjust"]);
    expect(options[0].detail).toMatch(/price difference/);
  });

  it("offers Mpillow Premium a re-adjustment or a free conversion to Mbolster", () => {
    const options = noRefundAlternatives({ productType: "pillow", tier: "premium" });
    expect(options.map((o) => o.action)).toEqual(["readjust", "convert"]);
    expect(options[1].detail).toMatch(/current fillings, free of charge/);
  });

  it("offers Mbolster nothing, since it needs no re-adjustment", () => {
    expect(noRefundAlternatives({ productType: "bolster", tier: null })).toEqual([]);
  });

  it("offers a pillow of unknown tier a re-adjustment only", () => {
    expect(noRefundAlternatives({ productType: "pillow", tier: null }).map((o) => o.action)).toEqual(["readjust"]);
  });

  it("never words an alternative as a refund", () => {
    for (const tier of ["basic", "premium", null] as const) {
      for (const o of noRefundAlternatives({ productType: "pillow", tier })) {
        expect(`${o.title} ${o.detail}`).not.toMatch(/refund|money back/i);
      }
    }
  });

  it("lets a customer ask for an exchange or a replacement, never a refund", () => {
    expect([...CUSTOMER_RETURN_RESOLUTIONS]).toEqual(["exchange", "replacement"]);
  });

  it("is open from delivery until the window ends, and closed otherwise", () => {
    const delivered = "2026-12-01T00:00:00.000Z";
    expect(alternativesWindowEnd(delivered, 30, new Date("2026-12-31T00:00:00.000Z"))?.toISOString()).toBe(
      "2026-12-31T00:00:00.000Z",
    );
    expect(alternativesWindowEnd(delivered, 30, new Date("2026-12-31T00:00:01.000Z"))).toBeNull();
    expect(alternativesWindowEnd(null, 30, new Date("2026-12-10T00:00:00.000Z"))).toBeNull();
  });
});
