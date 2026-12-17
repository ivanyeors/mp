import { describe, expect, it } from "vitest";
import { maskSensitive, passesLuhn } from "@/lib/support/mask";

describe("maskSensitive", () => {
  it("replaces Luhn-valid card numbers, with spaces, dashes or none", () => {
    expect(maskSensitive("my card is 4111 1111 1111 1111 thanks")).toBe("my card is [card number removed] thanks");
    expect(maskSensitive("4111-1111-1111-1111")).toBe("[card number removed]");
    expect(maskSensitive("4111111111111111")).toBe("[card number removed]");
    expect(maskSensitive("amex 3782 822463 10005.")).toBe("amex [card number removed].");
  });

  it("replaces an NRIC or FIN in any case", () => {
    expect(maskSensitive("NRIC s1234567d please")).toBe("NRIC [NRIC removed] please");
    expect(maskSensitive("FIN G7654321X")).toBe("FIN [NRIC removed]");
  });

  it("leaves an order number, a phone number and 16 digits that fail Luhn", () => {
    for (const keep of ["MP-20261216-0042", "9123 4567", "+65 9123 4567", "1234 5678 9012 3456", "order 20261216"]) {
      expect(maskSensitive(keep)).toBe(keep);
    }
    expect(passesLuhn("1234567890123456")).toBe(false);
    expect(passesLuhn("4111111111111111")).toBe(true);
  });

  it("leaves a 12-digit run, which is too short for a card", () => {
    expect(maskSensitive("4111 1111 1111")).toBe("4111 1111 1111");
  });
});
