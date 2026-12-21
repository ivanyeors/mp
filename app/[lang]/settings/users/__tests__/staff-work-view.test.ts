import { describe, expect, it } from "vitest";
import { defaultStaffWorkRange, staffWorkRange } from "@/lib/staff/work";
import {
  clampRange,
  customerText,
  drillTitle,
  historyNote,
  lastDays,
  latestText,
  noWorkInRangeText,
  presetOf,
  timeText,
  whatWasDone,
} from "../staff-work-view";

const NOW = Date.parse("2026-12-21T04:00:00.000Z");

describe("Staff work dates", () => {
  it("Last 30 days on the client is the range the server loads by default", () => {
    for (const at of ["2026-12-21T04:00:00.000Z", "2026-12-20T16:30:00.000Z", "2027-03-01T00:00:00.000Z"]) {
      const now = new Date(at);
      expect(lastDays(30, defaultStaffWorkRange(now).to)).toEqual(defaultStaffWorkRange(now));
    }
  });

  it("names the preset a range is, if any", () => {
    expect(presetOf({ from: "2026-12-15", to: "2026-12-21" }, "2026-12-21")).toBe(7);
    expect(presetOf({ from: "2026-11-22", to: "2026-12-21" }, "2026-12-21")).toBe(30);
    expect(presetOf({ from: "2026-09-23", to: "2026-12-21" }, "2026-12-21")).toBe(90);
    expect(presetOf({ from: "2026-12-14", to: "2026-12-20" }, "2026-12-21")).toBeNull();
  });

  it("keeps a picked range within what the server accepts, moving the edge that was not picked", () => {
    const before = { from: "2026-11-22", to: "2026-12-21" };
    const earlyStart = clampRange({ from: "2025-01-01", to: "2026-12-21" }, before);
    expect(earlyStart).toEqual({ from: "2025-01-01", to: "2026-01-01" });
    expect(staffWorkRange(earlyStart.from, earlyStart.to)).not.toBeNull();
    const lateEnd = clampRange({ from: "2024-06-01", to: "2026-12-21" }, { from: "2024-06-01", to: "2024-07-01" });
    expect(lateEnd).toEqual({ from: "2025-12-21", to: "2026-12-21" });
    expect(staffWorkRange(lateEnd.from, lateEnd.to)).not.toBeNull();
    expect(clampRange(before, before)).toBe(before);
  });

  it("says when nobody worked, and before which day only who did the customisation is known", () => {
    expect(noWorkInRangeText({ from: "2026-06-01", to: "2026-06-14" })).toBe("No Staff worked on Results between 1 Jun and 14 Jun 2026.");
    expect(noWorkInRangeText({ from: "2025-12-28", to: "2026-01-03" })).toBe("No Staff worked on Results between 28 Dec 2025 and 3 Jan 2026.");
    expect(noWorkInRangeText({ from: "2026-06-01", to: "2026-06-01" })).toBe("No Staff worked on Results on 1 Jun 2026.");
    expect(historyNote({ from: "2026-11-22", to: "2026-12-21" }, "2026-12-23")).toBe(
      "Before 23 Dec 2026, only who did the customisation is known.",
    );
    expect(historyNote({ from: "2026-12-23", to: "2026-12-30" }, "2026-12-23")).toBeNull();
    expect(historyNote({ from: "2026-11-22", to: "2026-12-21" }, null)).toBeNull();
  });

  it("latest is minutes or hours today, Yesterday, then the day", () => {
    const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
    expect(latestText(null, NOW)).toBe("—");
    expect(latestText(ago(0.5), NOW)).toBe("just now");
    expect(latestText(ago(42), NOW)).toBe("42m ago");
    expect(latestText(ago(150), NOW)).toBe("2h ago");
    expect(latestText("2026-12-20T15:00:00.000Z", NOW)).toBe("Yesterday");
    expect(latestText("2026-12-20T17:00:00.000Z", NOW)).toBe("11h ago");
    expect(latestText("2026-12-12T04:00:00.000Z", NOW)).toBe("12 Dec");
    expect(latestText("2025-12-12T04:00:00.000Z", NOW)).toBe("12 Dec 2025");
    expect(timeText("2027-01-30T06:02:00.000Z")).toBe("30 Jan, 14:02");
  });
});

describe("Staff work rows", () => {
  it("lists what was done oldest first, folding repeats", () => {
    expect(
      whatWasDone([
        { label: "Saved the fillings" },
        { label: "Saved the build" },
        { label: "Requested payment" },
        { label: "Saved the build" },
        { label: "Measured" },
      ]),
    ).toBe("Measured · Saved the build ×2 · Requested payment · Saved the fillings");
  });

  it("names the customer, or says the Result has no name yet or was deleted", () => {
    expect(customerText({ exists: true, customerName: "Grace Tan" })).toBe("Grace Tan");
    expect(customerText({ exists: true, customerName: null })).toBe("No name yet");
    expect(customerText({ exists: false, customerName: null })).toBe("Result deleted");
    expect(customerText({ exists: false, customerName: "Marcus Lim" })).toBe("Marcus Lim");
  });

  it("titles a profile by name, and unattributed work by its login", () => {
    const who = { memberId: "m", email: "studio@example.com", roleName: "Fulfilment", shared: true, archived: false };
    expect(drillTitle({ ...who, profileId: "p", name: "Amy" })).toEqual({
      heading: "Amy",
      sub: "studio@example.com · Fulfilment · Shared login",
      subject: "Amy",
      did: "What Amy did",
    });
    expect(drillTitle({ ...who, profileId: null, name: "Nobody chosen" }).heading).toBe("Nobody chosen on studio@example.com");
    expect(drillTitle({ ...who, shared: false, profileId: null, name: "No Staff profile" })).toMatchObject({
      heading: "No Staff profile on studio@example.com",
      sub: "Fulfilment · not credited to a Staff profile",
      did: "What was done",
    });
  });
});
