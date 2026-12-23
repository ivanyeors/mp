import { describe, expect, it } from "vitest";
import { findClaims } from "@/lib/claims";
import { feeCopyProblems } from "@/lib/pricing/service-copy.check";
import {
  ACCESSORIES_WARRANTY,
  NO_REFUND_POLICY,
  parsePolicyText,
  policyTextForChat,
  PRODUCT_WARRANTIES,
  REFUND_ALTERNATIVES,
  REFUND_HELP,
  returnsWarrantyForChat,
  SHIPPING_POLICY,
} from "./returns-warranty";

const VALUES = { measurementPremium: "$55", measurementBasic: "$35", readjustmentFee: "$42", homeVisitFee: "$25", freeWindowDays: "45" };

describe("the returns and warranty policy data", () => {
  it("says the re-adjustment fee is paid in person wherever it names it, as the page's copy must (ADR 0064)", () => {
    const all = [
      ...SHIPPING_POLICY.flatMap((l) => [l.text, l.chat ?? ""]),
      NO_REFUND_POLICY,
      ...REFUND_ALTERNATIVES.flatMap((a) => a.paragraphs),
      REFUND_HELP,
      ...ACCESSORIES_WARRANTY,
      ...PRODUCT_WARRANTIES.flatMap((p) => [p.adjustmentPolicy, ...p.highlights]),
    ];
    expect(all.flatMap((t) => feeCopyProblems(t))).toEqual([]);
    expect(feeCopyProblems(returnsWarrantyForChat(VALUES))).toEqual([]);
  });

  it("splits bold and links out of a line, keeping the words between them", () => {
    expect(parsePolicyText("Pay **$42** then [Book](/appointments?type=readjustment).")).toEqual([
      { kind: "text", text: "Pay " },
      { kind: "strong", text: "$42" },
      { kind: "text", text: " then " },
      { kind: "link", text: "Book", href: "/appointments?type=readjustment" },
      { kind: "text", text: "." },
    ]);
  });

  it("keeps internal links for the chat and drops the chat button and mail links to their words", () => {
    expect(policyTextForChat(REFUND_HELP, VALUES)).toBe("Not sure which option suits you? Chat with us or email sleep@mpillow.com.");
    expect(policyTextForChat(REFUND_ALTERNATIVES[0].paragraphs[2], VALUES)).toBe(
      "Or come back for a readjustment, $42 per session, paid in person at your visit. [Book a readjustment](/appointments?type=readjustment).",
    );
  });

  it("sends the chat to the page's delivery checker by name, not to one below", () => {
    const chat = returnsWarrantyForChat(VALUES);
    expect(chat).not.toMatch(/\bbelow\b/i);
    expect(chat).toContain("[delivery checker](/shipping-refund-policies)");
    expect(feeCopyProblems(chat)).toEqual([]);
    expect(findClaims(chat)).toEqual([]);
    expect(SHIPPING_POLICY.some((l) => l.text.includes("the delivery checker below"))).toBe(true);
  });
});
