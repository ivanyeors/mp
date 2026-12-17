import { describe, expect, it } from "vitest";
import { maskSensitive, passesLuhn } from "@/lib/support/mask";

describe("maskSensitive", () => {
  it("replaces Luhn-valid card numbers, with spaces, dashes or none", () => {
    expect(maskSensitive("my card is 4111 1111 1111 1111 thanks")).toBe("my card is [card number removed] thanks");
    expect(maskSensitive("4111-1111-1111-1111")).toBe("[card number removed]");
    expect(maskSensitive("4111111111111111")).toBe("[card number removed]");
    expect(maskSensitive("amex 3782 822463 10005.")).toBe("amex [card number removed].");
  });

  it("finds a card next to other digits: an expiry, a CVV, a date before it", () => {
    expect(maskSensitive("4111 1111 1111 1111 12/27")).toBe("[card number removed] 12/27");
    expect(maskSensitive("4111 1111 1111 1111 123")).toBe("[card number removed] 123");
    expect(maskSensitive("12 27 4111 1111 1111 1111")).toBe("12 27 [card number removed]");
    expect(maskSensitive("card 4111111111111111 cvv 123")).toBe("card [card number removed] cvv 123");
    expect(maskSensitive("ref 994111111111111111")).toBe("ref 99[card number removed]");
  });

  it("treats dots, several spaces and line breaks between the groups as separators", () => {
    expect(maskSensitive("4111.1111.1111.1111")).toBe("[card number removed]");
    expect(maskSensitive("4111   1111  1111 1111")).toBe("[card number removed]");
    expect(maskSensitive("4111\n1111\n1111\n1111")).toBe("[card number removed]");
    expect(maskSensitive("4111 1111\r\n1111 1111 exp 12/27")).toBe("[card number removed] exp 12/27");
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

  it("leaves ordinary numbers that sit next to each other", () => {
    for (const keep of [
      "Order MP-20261216-0042, phone 9123 4567",
      "Singapore 238823, $129.90",
      "postal 238823 for the $129 one",
      "call +65 9123 4567 or 6123 4567",
      "Order 20261216 0042 on 17.12.2026",
    ]) {
      expect(maskSensitive(keep)).toBe(keep);
    }
  });

  it("leaves a 12-digit run, which is too short for a card", () => {
    expect(maskSensitive("4111 1111 1111")).toBe("4111 1111 1111");
  });
});
