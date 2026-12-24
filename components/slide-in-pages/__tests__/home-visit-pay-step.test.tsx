// @vitest-environment jsdom
import { click } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMessages } from "@/lib/i18n/messages";

type Confirm = { type: "error"; error: { message: string } } | { type: "success" };

const h = vi.hoisted(() => ({
  state: { type: "loading" } as { type: string; checkout?: { confirm: () => Promise<unknown> }; error?: { message: string } },
  confirm: vi.fn(),
  now: vi.fn(async (): Promise<"released" | "paid" | "failed"> => "released"),
  onLeave: vi.fn(),
}));

vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("@/lib/stripe/browser", () => ({ stripeJs: async () => ({}) }));
vi.mock("@stripe/react-stripe-js/checkout", () => ({
  CheckoutElementsProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PaymentElement: () => <div data-testid="payment-element" />,
  useCheckoutElements: () => h.state,
}));
vi.mock("@/lib/appointments/release-hold", () => ({ releaseHomeVisitNow: h.now, releaseHomeVisitOnLeave: h.onLeave }));

const { default: HomeVisitPayStep, clockLabel } = await import("@/components/slide-in-pages/home-visit-pay-step");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const START = new Date("2027-01-05T04:00:00Z").getTime();
const copy = getMessages("en-US").slides.bookAppointment.flow.homeVisit;

let host: HTMLDivElement;
let root: Root;
const exits: string[] = [];
const clock = () => document.querySelector('[data-testid="home-visit-pay-clock"]')?.textContent;
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes(label))!;
const pass = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

async function show() {
  await act(async () =>
    root.render(
      <HomeVisitPayStep
        clientSecret="cs_secret_1"
        orderId="order-1"
        deadlineMs={START + 15 * 60_000}
        when="Fri, 8 Jan, 10:00 am – 1:00 pm"
        address="Blk 123 Example Street 4, Singapore 560123"
        people="1 person"
        feeLabel="$240"
        copy={copy}
        onExit={(why) => exits.push(why)}
      />,
    ),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
  exits.length = 0;
  h.confirm.mockReset();
  h.now.mockReset();
  h.now.mockResolvedValue("released");
  h.onLeave.mockReset();
  h.state = { type: "success", checkout: { confirm: h.confirm } };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  act(() => root.unmount());
  await pass(1000);
  host.remove();
  vi.useRealTimers();
});

describe("the clock", () => {
  it("reads minutes and seconds", () => {
    expect([clockLabel(900), clockLabel(61), clockLabel(9), clockLabel(0), clockLabel(-4)]).toEqual([
      "15:00",
      "1:01",
      "0:09",
      "0:00",
      "0:00",
    ]);
  });

  it("starts at 15:00 and counts down, with the visit, the fee and the no-refund line in view", async () => {
    await show();
    expect(clock()).toBe("15:00");
    await pass(61_000);
    expect(clock()).toBe("13:59");
    expect(host.textContent).toContain("Fri, 8 Jan, 10:00 am – 1:00 pm · 1 person");
    expect(host.textContent).toContain("Blk 123 Example Street 4, Singapore 560123");
    expect(host.textContent).toContain("There are no refunds on the home visit fee if you cancel.");
    expect(host.textContent).toContain("When the time runs out, we release your slot and you'll need to book again.");
    expect(button("Pay $240").disabled).toBe(false);
    expect(document.querySelector('[data-testid="payment-element"]')).not.toBeNull();
  });

  it("releases the time and says so when it reaches zero", async () => {
    await show();
    await pass(15 * 60_000);
    expect(h.now).toHaveBeenCalledExactlyOnceWith("order-1");
    expect(host.textContent).toContain("Your time ran out");
    expect(host.textContent).toContain("nothing was charged");
    expect(document.querySelector('[data-testid="payment-element"]')).toBeNull();
    await click(button("Pick a time again"));
    expect(exits).toEqual(["expired"]);
    await pass(60_000);
    expect(h.now).toHaveBeenCalledTimes(1);
  });

  it("says the payment arrived, not that the time ran out, when the fee turns out to be paid", async () => {
    h.now.mockResolvedValue("paid");
    await show();
    await pass(15 * 60_000);
    expect(host.textContent).not.toContain("Your time ran out");
    expect(host.textContent).toContain("We've got your payment");
    expect(host.textContent).toContain("Your receipt and calendar invite will reach your email shortly.");
    expect(document.querySelector("button")).toBeNull();
  });

  it("still says the time ran out when the release could not be confirmed: the hold ends by itself", async () => {
    h.now.mockResolvedValue("failed");
    await show();
    await pass(15 * 60_000);
    expect(host.textContent).toContain("Your time ran out");
  });
});

describe("leaving", () => {
  it("releases the time when the customer leaves the page", async () => {
    await show();
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(h.onLeave).toHaveBeenCalledExactlyOnceWith("order-1");
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(h.onLeave).toHaveBeenCalledTimes(1);
  });

  it("releases the time when the booking panel is closed", async () => {
    await show();
    act(() => root.unmount());
    await pass(1000);
    expect(h.onLeave).toHaveBeenCalledExactlyOnceWith("order-1");
    root = createRoot(host);
  });

  it("does not release while the payment is going through, so a bank's own page can open", async () => {
    let settlePayment: (r: Confirm) => void = () => {};
    h.confirm.mockReturnValue(new Promise<Confirm>((resolve) => (settlePayment = resolve)));
    await show();
    await click(button("Pay $240"));
    expect(button("Processing…").disabled).toBe(true);
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await pass(15 * 60_000);
    expect(h.onLeave).not.toHaveBeenCalled();
    expect(h.now).not.toHaveBeenCalled();

    await act(async () => settlePayment({ type: "error", error: { message: "Your card was declined." } }));
    await pass(1000);
    expect(host.textContent).toContain("Your time ran out");
    expect(h.now).toHaveBeenCalledTimes(1);
  });

  it("shows why a payment failed and lets the customer try again within the time", async () => {
    h.confirm.mockResolvedValue({ type: "error", error: { message: "Your card was declined." } });
    await show();
    await click(button("Pay $240"));
    await pass(0);
    expect(host.textContent).toContain("Your card was declined.");
    expect(button("Pay $240").disabled).toBe(false);
  });

  it("stays on the payment step, and says so, when going back could not release the time", async () => {
    h.now.mockResolvedValueOnce("failed");
    await show();
    await click(button("Change details"));
    await pass(0);
    expect(exits).toEqual([]);
    expect(host.textContent).toContain("We couldn't go back just now.");
    expect(button("Pay $240").disabled).toBe(false);
    await click(button("Change details"));
    await pass(0);
    expect(h.now).toHaveBeenCalledTimes(2);
    expect(exits).toEqual(["back"]);
  });

  it("recovers when the payment call itself breaks, so the customer is not left on a spinner", async () => {
    h.confirm.mockRejectedValue(new Error("network"));
    await show();
    await click(button("Pay $240"));
    await pass(0);
    expect(host.textContent).toContain("The payment didn't go through. Please try again.");
    expect(button("Pay $240").disabled).toBe(false);
  });

  it("releases the time first when the customer goes back to change details", async () => {
    await show();
    await click(button("Change details"));
    await pass(0);
    expect(h.now).toHaveBeenCalledExactlyOnceWith("order-1");
    expect(exits).toEqual(["back"]);
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(h.onLeave).not.toHaveBeenCalled();
  });

  it("offers Stripe's own page when the payment form cannot load here", async () => {
    h.state = { type: "error", error: { message: "blocked" } };
    await show();
    expect(host.textContent).toContain("We couldn't load the payment form here.");
    await click(button("Go back and try again"));
    await pass(0);
    expect(h.now).toHaveBeenCalledTimes(1);
    expect(exits).toEqual(["failed"]);
  });
});
