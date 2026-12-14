import { describe, expect, it } from "vitest";
import { holdClockStart } from "@/lib/results/hold-clock";
import { expiryDeadline, DEFAULT_SLA_SETTINGS } from "@/lib/sla-reminders";

describe("holdClockStart", () => {
  it("runs a hold's clock from when the card was authorised, not when the Result was made", () => {
    expect(holdClockStart("2026-12-01T02:00:00.000Z", "2026-12-06T02:00:00.000Z")).toBe("2026-12-06T02:00:00.000Z");
  });
  it("falls back to creation for a Result authorised as it was made", () => {
    expect(holdClockStart("2026-12-01T02:00:00.000Z", null)).toBe("2026-12-01T02:00:00.000Z");
  });
  it("a card authorised five days after the link was made is not expired the next morning", () => {
    const created = "2026-12-07T02:00:00.000Z";
    const authorised = "2026-12-12T02:00:00.000Z";
    const nextMorning = new Date("2026-12-13T01:00:00.000Z");
    const fromCreation = expiryDeadline(new Date(holdClockStart(created, null)), DEFAULT_SLA_SETTINGS);
    const fromAuthorisation = expiryDeadline(new Date(holdClockStart(created, authorised)), DEFAULT_SLA_SETTINGS);
    expect(fromCreation.getTime()).toBeLessThanOrEqual(nextMorning.getTime());
    expect(fromAuthorisation.getTime()).toBeGreaterThan(nextMorning.getTime());
  });
});
