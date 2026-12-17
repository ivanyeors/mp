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
    expect(maskSensitive("card 4111111111111111 cvv 123")).toBe("card [card number removed] cvv 123");
    expect(maskSensitive("ref 994111111111111111")).toBe("ref [card number removed]");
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
    for (const keep of ["MP-20261216-0042", "9123 4567", "+65 9123 4567", "order 20261216"]) {
      expect(maskSensitive(keep)).toBe(keep);
    }
    expect(passesLuhn("1234567890123456")).toBe(false);
    expect(passesLuhn("4111111111111111")).toBe(true);
  });

  it("keeps scanning after a hit: a card glued to a digit, and two cards in one message", () => {
    expect(maskSensitive("41111111111111112 4111 1111 1111 1111")).toBe("[card number removed]");
    expect(maskSensitive("4111 1111 1111 11112")).toBe("[card number removed]");
    expect(maskSensitive("124111 1111 1111 1111")).toBe("[card number removed]");
    expect(maskSensitive("card 4111 1111 1111 1111 and 5500 0000 0000 0004 too")).toBe("card [card number removed] and [card number removed] too");
  });

  it("deliberately over-masks, since when in doubt it masks: a date run into a card, and a bare 13 to 19 digit reference with a Luhn window", () => {
    expect(maskSensitive("12 27 4111 1111 1111 1111")).toBe("[card number removed]");
    expect(maskSensitive("1234 5678 9012 3456")).toBe("[card number removed]");
    expect(maskSensitive("Order ref 1234567890123456")).toBe("Order ref [card number removed]");
  });

  it("masks 2,000 characters of single-digit groups in well under 100 ms", () => {
    const run = Array.from({ length: 1000 }, (_, i) => String((i * 7) % 10)).join(" ");
    expect(run.length).toBeGreaterThanOrEqual(1999);
    const started = performance.now();
    maskSensitive(run);
    maskSensitive(run.replace(/ /g, ""));
    expect(performance.now() - started).toBeLessThan(100);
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

describe("maskSensitive, known leaks today (it.fails: each passes only while the output is still wrong)", () => {
  it.fails("a long reference before a card on the next line: today the reference's window takes the card's first group and the other 12 digits stay visible", () => {
    expect(maskSensitive("Order ref 1234567890123456\n4111 1111 1111 1111")).toBe("Order ref [card number removed]");
  });
});
