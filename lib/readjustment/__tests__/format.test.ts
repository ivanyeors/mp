import { describe, expect, it } from "vitest";

import { enUS } from "@/lib/i18n/messages/en-US";
import { zhCN } from "@/lib/i18n/messages/zh-CN";
import type { ReadjustmentQuote } from "@/lib/readjustment/eligibility";
import { bookedFeeLine, quoteBadge } from "@/lib/readjustment/format";

const LOCALES = [
  { locale: "en-US", rt: enUS.slides.bookAppointment.readjust, inStore: "paid in store", inPerson: "paid in person at your visit" },
  { locale: "zh-CN", rt: zhCN.slides.bookAppointment.readjust, inStore: "到店支付", inPerson: "到店时现场支付" },
] as const;

const FEE_QUOTES: ReadjustmentQuote[] = [
  { complimentary: false, fee: 30, reason: "not_premium" },
  { complimentary: false, fee: 30, reason: "free_visit_used" },
  { complimentary: false, fee: 30, reason: "window_ended", windowEndedOn: "2026-11-02" },
  { complimentary: false, fee: 30, reason: "no_free_visits" },
  { complimentary: false, fee: 30, reason: "unlisted" },
];

const PAY_ONLINE = /pay now|pay online|pay and book|pay \S+ and book|支付 \S+ 并预约|立即支付|在线支付/i;

describe.each(LOCALES)("re-adjustment fee wording, $locale", ({ locale, rt, inStore, inPerson }) => {
  it.each(FEE_QUOTES.map((q) => [q.complimentary ? "" : q.reason, q] as const))(
    "a %s fee badge names the fee and says it is paid in store",
    (_reason, quote) => {
      const badge = quoteBadge(quote, rt, locale);
      expect(badge).toContain("SGD 30.00");
      expect(badge).toContain(inStore);
      expect(badge).not.toMatch(PAY_ONLINE);
    },
  );

  it("the not-listed badge says it is paid in store", () => {
    expect(rt.badgeFee.replace("{fee}", "SGD 30.00")).toBe(`SGD 30.00 ${inStore}`);
  });

  it("a complimentary badge mentions no fee", () => {
    const badge = quoteBadge({ complimentary: true, fee: 0, seq: 1, freeUntil: "2026-12-30" }, rt, locale);
    expect(badge).not.toContain(inStore);
    expect(badge).not.toContain("SGD");
  });

  it("the booking summary note says the fee is paid in person, not at booking", () => {
    const note = rt.feeInPersonNote.replace("{fee}", "SGD 30.00");
    expect(note).toContain("SGD 30.00");
    expect(note).toContain(inPerson);
    expect(note).not.toMatch(PAY_ONLINE);
  });

  it("no booking string asks the customer to pay online", () => {
    for (const [key, value] of Object.entries(rt)) {
      if (typeof value === "string") expect(value, key).not.toMatch(PAY_ONLINE);
    }
  });

  it("the confirmed line: fee due in store, paid online for an old booking, complimentary otherwise", () => {
    const email = "ada@x.test";
    const due = bookedFeeLine({ complimentary: false, fee_amount: "30.00", fee_order_id: null, email }, rt);
    expect(due).toContain("SGD 30.00");
    expect(due).toBe(`SGD 30.00 ${inStore}`);
    const paid = bookedFeeLine({ complimentary: false, fee_amount: 30, fee_order_id: "ord-1", email }, rt);
    expect(paid).toBe(rt.confirmedPaid.replace("{fee}", "SGD 30.00").replace("{email}", email));
    expect(bookedFeeLine({ complimentary: true, fee_amount: 0, fee_order_id: null, email }, rt)).toBe(rt.confirmedFree);
    expect(bookedFeeLine({ complimentary: false, fee_amount: 0, fee_order_id: null, email }, rt)).toBe(rt.confirmedFree);
  });
});
