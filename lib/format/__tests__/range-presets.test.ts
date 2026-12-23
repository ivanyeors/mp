import { describe, expect, it } from "vitest";
import { monthStart, rangePresets } from "../range-presets";

const table = (today: string) =>
  Object.fromEntries(rangePresets(today).map((p) => [p.label, `${p.range.from} ${p.range.to}`]));

describe("rangePresets", () => {
  it("crosses the year at the start of January", () => {
    expect(table("2027-01-02")).toEqual({
      "Last 7 days": "2026-12-27 2027-01-02",
      "Last 30 days": "2026-12-04 2027-01-02",
      "This month": "2027-01-01 2027-01-02",
      "Last month": "2026-12-01 2026-12-31",
      "Last 3 months": "2026-11-01 2027-01-02",
      "Last 6 months": "2026-08-01 2027-01-02",
      "This year": "2027-01-01 2027-01-02",
      "Last 12 months": "2026-02-01 2027-01-02",
    });
  });

  it("on a 31st, does not skip the shorter months before it", () => {
    expect(table("2026-03-31")).toMatchObject({
      "Last 7 days": "2026-03-25 2026-03-31",
      "Last month": "2026-02-01 2026-02-28",
      "Last 3 months": "2026-01-01 2026-03-31",
      "Last 6 months": "2025-10-01 2026-03-31",
    });
    expect(table("2028-03-31")["Last month"]).toBe("2028-02-01 2028-02-29");
  });
});

it("monthStart gives the 1st of an earlier month", () => {
  expect(monthStart("2026-12-22", 5)).toBe("2026-07-01");
  expect(monthStart("2026-03-31", 5)).toBe("2025-10-01");
});
