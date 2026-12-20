import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/admin", () => ({ getAdminContext: async () => null }));
vi.mock("@/lib/auth/customer-identity", () => ({ linkCustomerToAuthUser: async () => ({ id: "x" }) }));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => null }));
vi.mock("@/lib/shop/customer-addresses", () => ({ getCurrentCustomerId: async () => null }));

const server = await import("../server");

describe("lib/star-catch/server", () => {
  it("holds the protocol constants of the PRD", () => {
    expect(server.DEADLINE_MS).toBe(128000);
    expect(server.TAP_TOLERANCE_MS).toBe(250);
    expect(server.BOARD_LIMIT).toBe(20);
    expect(server.GUEST_COOKIE).toBe("mp_sc_guest");
    expect(server.GUEST_COOKIE_MAX_AGE_S).toBe(2592000);
    expect(server.MAX_TAP_NUMBERS).toBe(1800);
  });

  it("a guest key is 43 base64url characters, and only that is accepted", () => {
    const key = server.newGuestKey();
    expect(server.isGuestKey(key)).toBe(true);
    expect(server.newGuestKey()).not.toBe(key);
    for (const bad of [undefined, "", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}=`, `${"a".repeat(42)}/`]) {
      expect(server.isGuestKey(bad)).toBe(false);
    }
    expect(server.guestKeyHash(key)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("the digest is the SHA-256 of the canonical list the database also hashes", () => {
    expect(server.tapsDigest([1000, 400, 300, 2000, 800, 200, 59000, 100, 100])).toBe(
      "74e09582ef930966d8cc2a2103d0a64577fefea90ec462f395d7a2bb260f80a0",
    );
    expect(server.tapsDigest([])).toBe("4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945");
  });

  it("parseTaps keeps safe integers in threes and turns -0 into 0", () => {
    expect(server.parseTaps([-0, 1, 2])).toEqual([0, 1, 2]);
    expect(Object.is(server.parseTaps([-0, 1, 2])![0], 0)).toBe(true);
    expect(server.parseTaps([1, 2])).toBeNull();
    expect(server.parseTaps(new Array(1801 * 3).fill(0))).toBeNull();
  });

  it("the week starts again on Monday 00:00 in Singapore", () => {
    expect(server.weekResetsAt(Date.parse("2026-12-21T04:00:00Z"))).toBe("2026-12-27T16:00:00.000Z");
    expect(server.weekResetsAt(Date.parse("2026-12-27T15:59:59Z"))).toBe("2026-12-27T16:00:00.000Z");
    expect(server.weekResetsAt(Date.parse("2026-12-27T16:00:00Z"))).toBe("2027-01-03T16:00:00.000Z");
  });
});
