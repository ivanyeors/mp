import { describe, expect, it } from "vitest";
import { parseSearchHealthRange, searchHealthWindow } from "@/lib/seo-metrics/search-health-range";

describe("search health range", () => {
  it("covers exactly the picked number of days, today included", () => {
    expect(searchHealthWindow("28d", "2026-12-05")).toEqual({ from: "2026-11-08", to: "2026-12-05" });
    expect(searchHealthWindow("12m", "2026-03-01")).toEqual({ from: "2025-03-03", to: "2026-03-01" });
  });

  it("falls back to the default for anything a client sends that is not a range", () => {
    expect(parseSearchHealthRange("6m")).toBe("6m");
    expect(parseSearchHealthRange("16m")).toBe("3m");
    expect(parseSearchHealthRange(undefined)).toBe("3m");
    expect(parseSearchHealthRange("'; drop table")).toBe("3m");
  });
});
