// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import "@/components/block-editor/__tests__/dom";
import type { JourneyOrder } from "@/lib/ecommerce/order-journey";
import { OrderJourney } from "../order-journey";

const SHIP_TO = { recipient: "Mei Tan", line1: "5 Fernbrook Road" };
const COLLECT = { ...SHIP_TO, collect_location: { id: "p1", name: "Mpillow Studio Tai Seng" } };

let root: Root | null = null;
let host: HTMLElement;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
});

function mount(over: Partial<JourneyOrder>): HTMLElement {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <OrderJourney
        order={{ status: "pending", shipping_address: SHIP_TO, created_at: "2026-12-01T02:00:00Z", ...over }}
      />,
    ),
  );
  return host;
}

const stageWith = (tag: string) =>
  [...host.querySelectorAll("li[data-status]")]
    .filter((li) => [...li.querySelectorAll("[data-slot=badge]")].some((b) => b.textContent === tag))
    .map((li) => li.getAttribute("data-status"));

const currentStages = () =>
  [...host.querySelectorAll("[aria-current]")].map((el) => [el.getAttribute("data-status"), el.getAttribute("aria-current")]);

const summary = () => host.querySelector("[data-testid=journey-summary]")?.textContent;

describe("OrderJourney", () => {
  for (const status of ["pending", "processing", "delivered", "cancelled"] as const) {
    it(`tags only Pending as Start and only Delivered as Final on a ${status} order`, () => {
      mount({ status, paid_at: status === "pending" ? null : "2026-12-02T02:00:00Z" });
      expect(stageWith("Start")).toEqual(["pending"]);
      expect(stageWith("Final")).toEqual(["delivered"]);
    });
  }

  it("marks only the order's own status as the current step", () => {
    mount({ status: "processing", paid_at: "2026-12-02T02:00:00Z" });
    expect(currentStages()).toEqual([["processing", "step"]]);
    expect(summary()).toBe("Stage 3 of 5 · Fulfilment");
  });

  it("orders the stages from Pending to Delivered under their phases", () => {
    mount({ status: "confirmed", paid_at: "2026-12-02T02:00:00Z" });
    expect([...host.querySelectorAll("li[data-status]")].map((li) => li.getAttribute("data-status"))).toEqual([
      "pending",
      "confirmed",
      "processing",
      "shipped",
      "delivered",
    ]);
    expect(host.textContent).toContain("Payment");
    expect(host.textContent).toContain("Fulfilment");
    expect(host.textContent).toContain("Complete");
  });

  it("says Journey complete on a delivered order and has no exit branch", () => {
    mount({ status: "delivered", paid_at: "2026-12-02T02:00:00Z", delivered_at: "2026-12-05T02:00:00Z" });
    expect(summary()).toBe("Journey complete");
    expect(currentStages()).toEqual([["delivered", "step"]]);
    expect(host.querySelector("[data-testid=journey-exit]")).toBeNull();
  });

  it("hangs a cancelled order's branch off the last stage it reached and says the journey ended", () => {
    mount({ status: "cancelled", paid_at: "2026-12-02T02:00:00Z" });
    expect(summary()).toBe("Left the journey after Confirmed");
    expect(currentStages()).toEqual([]);
    const branch = host.querySelector("[data-testid=journey-exit]")!;
    expect(branch.closest("li[data-status]")?.getAttribute("data-status")).toBe("confirmed");
    expect(branch.textContent).toContain("Cancelled");
    expect(branch.textContent).toContain("Journey ended here");
  });

  it("says a partially refunded order can still move on", () => {
    mount({ status: "partially_refunded", paid_at: "2026-12-02T02:00:00Z" });
    const branch = host.querySelector("[data-testid=journey-exit]")!;
    expect(branch.textContent).toContain("Order can still move on");
    expect(branch.textContent).not.toContain("Journey ended here");
    expect(summary()).toBe("Stage 2 of 5 · Fulfilment");
  });

  it("does not call a disputed delivered order complete and names the dispute", () => {
    mount({ status: "disputed", paid_at: "2026-12-02T02:00:00Z", delivered_at: "2026-12-05T02:00:00Z" });
    expect(host.textContent).not.toContain("Journey complete");
    expect(host.textContent).not.toContain("Journey still complete");
    expect(summary()).toBe("Disputed after Delivered");
    expect(host.querySelector("[data-testid=journey-exit]")?.textContent).toContain("Disputed");
  });

  it("says a failed payment ended the journey after Pending", () => {
    mount({ status: "payment_failed" });
    expect(summary()).toBe("Left the journey after Pending");
    const branch = host.querySelector("[data-testid=journey-exit]")!;
    expect(branch.closest("li[data-status]")?.getAttribute("data-status")).toBe("pending");
    expect(branch.textContent).toContain("Payment failed");
    expect(branch.textContent).toContain("Journey ended here");
  });

  it("leaves Shipped out of a self-collect order", () => {
    mount({ status: "processing", shipping_address: COLLECT, paid_at: "2026-12-02T02:00:00Z" });
    expect(host.querySelector("li[data-status=shipped]")).toBeNull();
    expect(summary()).toBe("Stage 3 of 4 · Fulfilment");
  });
});
