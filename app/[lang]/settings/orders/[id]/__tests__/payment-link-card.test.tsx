// @vitest-environment jsdom
import { click, settle } from "@/components/block-editor/__tests__/dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatCurrency } from "@/lib/i18n/currencies";
import type { OrderTimelineEvent } from "@/lib/types/ecommerce";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ children }: { children: ReactNode }) => <select aria-label="How it was paid">{children}</select>,
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectGroupLabel: () => null,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));

const { PaymentLinkCard } = await import("../payment-link-card");
type Props = Parameters<typeof PaymentLinkCard>[0];

const PAID_AT = "2026-12-18T14:43:00Z";
const AMOUNT = formatCurrency(128);
const UNPAID = { status: "pending", paid_at: null, order_number: "MP-1", total: 128, payment_method: null };
const PAID_BY_STRIPE = { ...UNPAID, status: "confirmed", paid_at: PAID_AT, payment_method: "stripe" };
const LINK = {
  token: "tok",
  expiresAt: "2099-12-25T15:25:00Z",
  createdByEmail: "owner@example.com",
  lastSentAt: null,
  lastSentTo: null,
  sendCount: 0,
  locale: "en-SG",
};
const event = (metadata: Record<string, unknown>): OrderTimelineEvent =>
  ({ id: "e1", order_id: "o1", event_type: "payment_confirmed", message: "", metadata, created_at: PAID_AT }) as OrderTimelineEvent;
const WEBHOOK = [event({ stripe_session_id: "cs_test_1", payment_intent: "pi_test_1" })];
const staffMarked = (payment_method: string, marked_by: string | null = "sg@example.com") => [
  event({ source: "staff_mark_paid", marked_by, payment_method, payment_intent: null }),
];

let root: Root | null = null;
let host: HTMLElement;
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, payments: [] }) })),
  );
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const props = (over: Partial<Props> = {}): Props => ({
  orderId: "o1",
  order: UNPAID,
  timeline: [],
  link: LINK,
  live: null,
  compact: false,
  canEdit: true,
  onPaid: () => {},
  ...over,
});
function render(over: Partial<Props> = {}) {
  act(() => root!.render(<PaymentLinkCard {...props(over)} />));
}
function mount(over: Partial<Props> = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  render(over);
}

const qr = () => document.querySelector("[aria-label='Payment link QR code']");
const button = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text);
const status = () => [...host.querySelectorAll("[role=status]")].map((s) => s.textContent ?? "").join(" | ");

describe("Payment link card while waiting", () => {
  it("leads with the QR, says it is waiting in a status, and offers marking paid only as an outline button", () => {
    mount({ live: { checkedAt: new Date("2026-12-18T15:42:05Z"), failing: false, checkNow: () => {} } });
    expect(qr()).not.toBeNull();
    expect(status()).toContain("Waiting for a payment through this link");
    expect(status()).toContain("shop’s printed QR never shows here");
    expect(status()).toContain("this card turns green by itself");
    expect(host.textContent).toContain("Live · last checked 11:42:05");
    expect(host.textContent).toContain(AMOUNT);

    const trigger = button("Mark paid another way")!;
    const classes = trigger.className.split(/\s+/);
    expect(classes).toContain("btn-brand-outline");
    expect(classes).not.toContain("btn-brand");
    expect(button("Mark as paid")).toBeUndefined();
    expect(host.textContent).toContain("A payment through this link records itself.");
  });

  it("pulses its dot three times at most, and only when motion is allowed", () => {
    mount();
    const dot = host.querySelector("[data-live-dot]")!;
    expect(dot.innerHTML).toMatch(/motion-safe:animate-\[ping_[^\]]*_3\]/);
    expect(dot.innerHTML).not.toMatch(/(^|\s)animate-/);
  });

  it("shows no live line until the page has checked once", () => {
    mount({ live: { checkedAt: null, failing: false, checkNow: () => {} } });
    expect(host.textContent).not.toContain("last checked");
  });

  it("stays the full waiting card even when asked to be compact", () => {
    mount({ compact: true });
    expect(qr()).not.toBeNull();
    expect(button("Mark paid another way")).toBeDefined();
  });
});

describe("Payment link card when it can't check", () => {
  it("turns the status amber, says so in the header, and Check now checks", async () => {
    const checkNow = vi.fn();
    mount({ live: { checkedAt: new Date("2026-12-18T15:41:00Z"), failing: true, checkNow } });
    expect(status()).toContain("Can’t check for the payment right now");
    expect(status()).not.toContain("Waiting for a payment");
    expect(host.textContent).toContain("Not checking: last checked 11:41:00");
    await click(button("Check now")!);
    expect(checkNow).toHaveBeenCalledTimes(1);
    expect(qr()).not.toBeNull();
  });
});

describe("Payment link card once the link expired", () => {
  it("hides the QR behind a placeholder and still offers renewing and marking paid", () => {
    mount({ link: { ...LINK, expiresAt: "2020-01-01T00:00:00Z" } });
    expect(qr()).toBeNull();
    expect(host.textContent).toContain("The QR comes back when you renew the link");
    expect(host.textContent).toContain("Expired");
    expect(status()).toContain("The link expired before the customer paid");
    expect(button("Renew and email it")).toBeDefined();
    expect(host.textContent).toContain("Renewing gives it another 7 days.");
    expect(button("Mark paid another way")).toBeDefined();
  });
});

describe("Payment link card once the customer paid through the link", () => {
  it("turns into a paid state with nothing to press", () => {
    mount({ order: PAID_BY_STRIPE, timeline: WEBHOOK });
    expect(host.textContent).toContain("Paid through the link");
    expect(status()).toContain(`The customer paid ${AMOUNT} on their phone`);
    expect(status()).toContain("Stripe confirmed it.");
    expect(host.textContent).toContain("The link stops working now that the order is paid.");
    expect(qr()).toBeNull();
    expect(button("Mark paid another way")).toBeUndefined();
    expect(button("Email the link")).toBeUndefined();
    expect(host.querySelector("input[aria-label='Payment link']")).toBeNull();
  });

  it("is one compact row in the side column", () => {
    mount({ order: PAID_BY_STRIPE, timeline: WEBHOOK, compact: true });
    expect(host.textContent).toContain("Paid through the link");
    expect(host.textContent).toContain(`${AMOUNT} · 18 Dec 2026`);
    expect(host.textContent).toContain("The link is closed.");
    expect(host.textContent).not.toContain("Stripe confirmed it.");
  });
});

describe("Payment link card once staff marked it paid", () => {
  it("says staff marked it, who and how, and never that it was paid through the link", () => {
    mount({ order: { ...PAID_BY_STRIPE, payment_method: "cash" }, timeline: staffMarked("cash") });
    expect(host.textContent).toContain("Marked paid by staff");
    expect(host.textContent).toContain("Paid in cash");
    expect(status()).toContain("sg@example.com marked it paid: Cash");
    expect(host.textContent).toContain("The link stopped working when it was marked paid.");
    expect(host.textContent).not.toContain("Paid through the link");
    expect(host.querySelector("[data-payment-link=paidByLink]")).toBeNull();
    expect(button("Mark paid another way")).toBeUndefined();
  });

  it("names a matched Stripe payment, and says Staff when nobody is on record", () => {
    mount({ order: PAID_BY_STRIPE, timeline: staffMarked("stripe", null) });
    expect(host.textContent).toContain("Paid by an earlier Stripe payment");
    expect(status()).toContain("Staff marked it paid: a Stripe payment");
    expect(host.textContent).not.toContain("Paid through the link");
  });

  it("is one compact row in the side column, without green", () => {
    mount({ order: { ...PAID_BY_STRIPE, payment_method: "bank_transfer" }, timeline: staffMarked("bank_transfer"), compact: true });
    expect(host.textContent).toContain("sg@example.com marked it paid: PayNow or bank transfer to our account");
    expect(host.textContent).toContain("The link is closed.");
    expect(host.innerHTML).not.toContain("green");
  });
});

describe("Payment link card for a paid order with no record of how", () => {
  it("says paid and points to the timeline", () => {
    mount({ order: PAID_BY_STRIPE, timeline: [] });
    expect(host.textContent).toContain("See the timeline for how.");
    expect(host.textContent).not.toContain("Paid through the link");
    expect(host.textContent).not.toContain("Marked paid by staff");
  });
});

describe("Payment link card for a closed order", () => {
  it("keeps today's Closed badge and emailed line", () => {
    mount({ order: { ...UNPAID, status: "cancelled" } });
    expect(host.textContent).toContain("Closed");
    expect(host.textContent).toContain("The link was never emailed. Made by owner@example.com.");
    expect(qr()).toBeNull();
  });
});

describe("Mark paid another way while the payment lands", () => {
  it("closes the open dialog when the order turns paid, by unmounting it", async () => {
    mount();
    await click(button("Mark paid another way")!);
    await settle(50);
    expect(document.querySelector("[role=dialog]")?.textContent).toContain("Mark order #MP-1 paid another way");

    render({ order: PAID_BY_STRIPE, timeline: WEBHOOK });
    await settle(50);
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.body.textContent).not.toContain("paid another way");
    expect(host.textContent).toContain("Paid through the link");
  });
});
