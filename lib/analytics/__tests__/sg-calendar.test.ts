import { describe, expect, it } from "vitest";
import { sgBucketLabel, sgBuckets, sgDate, sgDayRange, sgDayRangeIso, sgDayStart } from "../sg-calendar";

const holds = (range: { from: Date; toExclusive: Date }, sgTime: string) => {
  const at = new Date(sgTime);
  return at >= range.from && at < range.toExclusive;
};

describe("Singapore days", () => {
  it("files an instant under its Singapore date, not its UTC one", () => {
    expect(sgDate("2026-04-30T17:00:00Z")).toBe("2026-05-01");
    expect(sgDate("2026-04-30T15:59:59Z")).toBe("2026-04-30");
  });

  it("starts a day at Singapore midnight", () => {
    expect(sgDayStart("2026-05-01").toISOString()).toBe("2026-04-30T16:00:00.000Z");
  });

  it("covers midnight on the first day to midnight after the last, and nothing either side", () => {
    const iso = sgDayRangeIso("2026-08-05", "2026-09-17");
    expect(iso).toEqual({ from: "2026-08-04T16:00:00.000Z", to: "2026-09-17T16:00:00.000Z" });
    const range = sgDayRange(iso.from, iso.to);
    expect([range.fromDay, range.toDay]).toEqual(["2026-08-05", "2026-09-17"]);
    expect(holds(range, "2026-08-04T23:59:59+08:00")).toBe(false);
    expect(holds(range, "2026-08-05T00:00:00+08:00")).toBe(true);
    expect(holds(range, "2026-09-17T23:59:59+08:00")).toBe(true);
    expect(holds(range, "2026-09-18T00:00:00+08:00")).toBe(false);
  });

  it("takes a single day", () => {
    const iso = sgDayRangeIso("2026-09-05", "2026-09-05");
    const range = sgDayRange(iso.from, iso.to);
    expect([range.fromDay, range.toDay]).toEqual(["2026-09-05", "2026-09-05"]);
    expect(range.toExclusive.getTime() - range.from.getTime()).toBe(86_400_000);
  });

  it("crosses a year end", () => {
    const iso = sgDayRangeIso("2026-12-20", "2027-01-03");
    expect(iso).toEqual({ from: "2026-12-19T16:00:00.000Z", to: "2027-01-03T16:00:00.000Z" });
    expect(sgDayRange(iso.from, iso.to)).toMatchObject({ fromDay: "2026-12-20", toDay: "2027-01-03" });
  });

  it("covers whole months exactly as before when the days are a month's first and last", () => {
    const range = sgDayRange("2026-04-30T16:00:00.000Z", "2026-10-31T15:59:59.999Z");
    expect(range.from.toISOString()).toBe("2026-04-30T16:00:00.000Z");
    expect(range.toExclusive.toISOString()).toBe("2026-10-31T16:00:00.000Z");
  });

  it("refuses a range that ends before it starts, and one that is not dates", () => {
    expect(() => sgDayRange("2026-06-01T00:00:00Z", "2026-03-01T00:00:00Z")).toThrow("Invalid date range");
    expect(() => sgDayRange("2026-06-01T00:00:00+08:00", "2026-06-01T00:00:00+08:00")).toThrow("Invalid date range");
    expect(() => sgDayRange("2026-09-06T10:00:00+08:00", "2026-09-06T05:00:00+08:00")).toThrow("Invalid date range");
    expect(() => sgDayRange("nope", "2026-03-01T00:00:00Z")).toThrow("Invalid date range");
    expect(() => sgDayRangeIso("2026-09-17", "2026-09-05")).toThrow("Invalid date range");
    for (const junk of ["", "nope", "2026-13-01", "2026-02-31", "2026-9-5"]) {
      expect(() => sgDayRangeIso(junk, "2026-12-31")).toThrow(/Invalid date/);
      expect(() => sgDayRangeIso("2026-01-01", junk)).toThrow(/Invalid date/);
    }
  });
});

describe("buckets of a series over time", () => {
  const labels = (from: string, to: string, year?: "short" | "full") => sgBuckets(from, to).map((b) => sgBucketLabel(b, year));

  it("holds only the selected days in a first and last month that are partly selected, and says so", () => {
    expect(sgBuckets("2026-08-05", "2026-10-17")).toEqual([
      { unit: "month", from: "2026-08-05", to: "2026-08-31" },
      { unit: "month", from: "2026-09-01", to: "2026-09-30" },
      { unit: "month", from: "2026-10-01", to: "2026-10-17" },
    ]);
    expect(labels("2026-08-05", "2026-10-17")).toEqual(["5–31 Aug", "Sep", "1–17 Oct"]);
    expect(labels("2026-08-05", "2026-10-17", "full")).toEqual(["5–31 Aug 2026", "Sep 2026", "1–17 Oct 2026"]);
  });

  it("names whole months plainly, across a year end and in February", () => {
    expect(labels("2026-11-01", "2027-02-28", "short")).toEqual(["Nov 26", "Dec 26", "Jan 27", "Feb 27"]);
    expect(labels("2027-11-01", "2028-02-28").at(-1)).toBe("1–28 Feb");
    expect(labels("2027-11-01", "2028-02-29").at(-1)).toBe("Feb");
  });

  it("names a part month of one day by that day", () => {
    expect(labels("2026-08-31", "2026-11-01")).toEqual(["31 Aug", "Sep", "Oct", "1 Nov"]);
  });

  it("goes by day up to 62 days, and by month past that", () => {
    expect(sgBuckets("2026-07-01", "2026-08-31")).toHaveLength(62);
    expect(sgBuckets("2026-07-01", "2026-09-01").map((b) => b.unit)).toEqual(["month", "month", "month"]);
    expect(labels("2026-09-30", "2026-10-01")).toEqual(["30 Sep", "1 Oct"]);
    expect(labels("2026-09-05", "2026-09-05")).toEqual(["5 Sep"]);
  });
});
