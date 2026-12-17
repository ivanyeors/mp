process.env.NEXT_PUBLIC_SITE_URL = "https://custom.mpillow.com";

import { describe, expect, it } from "vitest";
import { getEmailCase } from "../registry";
import { renderPaymentLinkReminderEmail } from "../payment-request";
import { renderBalanceDueReminderEmail } from "../results";
import { sampleBalanceDue, samplePaymentRequest } from "../__fixtures__/samples";

const ENDS = "2026-12-20T09:30:00.000Z";
const ENDS_SG = /Sun, 20 Dec 2026, 5:30\s?pm/i;

describe("the last-day reminders state when the hold or link ends", () => {
  it.each(["order.payment_link_reminder_last_day", "results.balance_due_last_day"])("%s never says tomorrow", (id) => {
    const { subject, html, text } = getEmailCase(id)!.render("happy");
    expect(`${subject}\n${html}\n${text}`).not.toMatch(/tomorrow/i);
  });

  it("the Payment link reminder gives the link's end date and time in Singapore", () => {
    const { text, html } = renderPaymentLinkReminderEmail({ ...samplePaymentRequest(), lastDay: true, endsAt: ENDS });
    expect(text.split("\n")[0]).toMatch(ENDS_SG);
    expect(html).toMatch(ENDS_SG);
  });

  it("the Payment reminder gives the card hold's end date and time in Singapore", () => {
    const { text, html } = renderBalanceDueReminderEmail({ ...sampleBalanceDue(), lastDay: true, endsAt: ENDS });
    expect(text.split("\n")[0]).toMatch(ENDS_SG);
    expect(html).toMatch(ENDS_SG);
  });
});
