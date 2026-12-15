import { describe, expect, it } from "vitest";
import { holdCheckoutWindow } from "@/lib/authorization-hold/checkout-window";

const MIN = 60_000;

describe("holdCheckoutWindow", () => {
  it("gives the card page between 60 and 90 minutes, never Stripe's 24 hours", () => {
    for (const offset of [0, 1, 29 * MIN + 59_999, 30 * MIN, 47 * MIN]) {
      const now = Date.UTC(2026, 11, 15, 1, 0, 0) + offset;
      const life = holdCheckoutWindow(now).expiresAt.getTime() - now;
      expect(life).toBeGreaterThan(60 * MIN);
      expect(life).toBeLessThanOrEqual(90 * MIN);
    }
  });

  it("is the same page for two presses a moment apart, so Stripe replays one session", () => {
    const now = Date.UTC(2026, 11, 15, 1, 5, 0);
    expect(holdCheckoutWindow(now + 40_000)).toEqual(holdCheckoutWindow(now));
  });

  it("is a new page once the slot has passed, so an expired session is not replayed", () => {
    const now = Date.UTC(2026, 11, 15, 1, 5, 0);
    expect(holdCheckoutWindow(now + 95 * MIN).slot).not.toBe(holdCheckoutWindow(now).slot);
  });
});
