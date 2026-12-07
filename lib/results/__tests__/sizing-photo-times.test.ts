import { describe, expect, it } from "vitest";
import { daysTakenBeforeUpload, plausibleTakenAt } from "@/lib/results/sizing-photo-times";

const RECEIVED = new Date("2026-12-07T02:00:00.000Z");

describe("plausibleTakenAt", () => {
  it("keeps a time up to a day ahead, for a phone clock or time zone a little off", () => {
    expect(plausibleTakenAt("2026-12-07T01:59:00+00:00", RECEIVED)).toBe("2026-12-07T01:59:00.000Z");
    expect(plausibleTakenAt("2026-12-08T01:59:00.000Z", RECEIVED)).toBe("2026-12-08T01:59:00.000Z");
  });

  it("drops a time more than a day in the future, before 2000, or missing", () => {
    expect(plausibleTakenAt("2026-12-08T02:01:00.000Z", RECEIVED)).toBeNull();
    expect(plausibleTakenAt("1999-12-31T23:59:59.000Z", RECEIVED)).toBeNull();
    expect(plausibleTakenAt(null, RECEIVED)).toBeNull();
    expect(plausibleTakenAt(undefined, RECEIVED)).toBeNull();
  });
});

describe("daysTakenBeforeUpload", () => {
  it("counts whole days when the photo is at least a day older than its upload", () => {
    expect(daysTakenBeforeUpload("2026-12-06T02:00:00.000Z", "2026-12-07T02:00:00.000Z")).toBe(1);
    expect(daysTakenBeforeUpload("2026-09-01T00:00:00.000Z", "2026-12-07T02:00:00.000Z")).toBe(97);
  });

  it("says nothing for a photo taken the same day, after upload, or with a time missing", () => {
    expect(daysTakenBeforeUpload("2026-12-06T02:00:01.000Z", "2026-12-07T02:00:00.000Z")).toBeNull();
    expect(daysTakenBeforeUpload("2026-12-07T03:00:00.000Z", "2026-12-07T02:00:00.000Z")).toBeNull();
    expect(daysTakenBeforeUpload(null, "2026-12-07T02:00:00.000Z")).toBeNull();
    expect(daysTakenBeforeUpload("2026-12-06T00:00:00.000Z", null)).toBeNull();
  });
});
