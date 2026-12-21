// @vitest-environment jsdom
import { settle } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/settings/appointments" }));

const { ReadjustmentPanel } = await import("../readjustment-panel");

const base = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaab01",
  customer_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  status: "booked",
  purchase_source: "platform",
  order_number: "1042",
  product_label: "Basic Mpillow · Size M",
  purchase_paid_at: "2026-06-01T04:00:00.000Z",
  unlisted_where: null,
  unlisted_reference: null,
  complimentary: false,
  fee_amount: "30.00",
  fee_order_id: null,
  fee_order_number: null,
  fee_order_status: null,
  purchase_order_id: "oooooooo-oooo-4ooo-8ooo-oooooooooooo",
};

let container: HTMLDivElement;
let root: Root;

async function render(booking: Record<string, unknown>, canEdit = true) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ ok: true, booking }), { status: 200 })),
  );
  await act(async () => {
    root.render(<ReadjustmentPanel bookingId={booking.id as string} canEdit={canEdit} />);
  });
  await settle();
  return container.textContent ?? "";
}

const links = () => [...container.querySelectorAll("a")].map((a) => ({ text: a.textContent, href: a.getAttribute("href") }));

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("ReadjustmentPanel money", () => {
  it("tells Staff to collect a fee due at the visit, never that it was paid", async () => {
    const text = await render(base);
    expect(text).toContain("Collect SGD 30.00 at the visit");
    expect(text).toContain("add the Re-adjustment service");
    expect(text).not.toMatch(/Paid/);
    expect(links()).toContainEqual({
      text: "Create a Staff order",
      href: "/en-sg/settings/customers/cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    });
  });

  it("shows a fee paid online as Paid with its order link", async () => {
    const text = await render({
      ...base,
      fee_order_id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      fee_order_number: "2001",
      fee_order_status: "confirmed",
    });
    expect(text).toContain("Paid SGD 30.00");
    expect(text).not.toContain("Collect");
    expect(links()).toContainEqual({ text: "Order #2001", href: "/en-sg/settings/orders/ffffffff-ffff-4fff-8fff-ffffffffffff" });
  });

  it("shows a complimentary visit as its badge", async () => {
    const text = await render({ ...base, complimentary: true, fee_amount: 0 });
    expect(text).toContain("Complimentary");
    expect(text).not.toMatch(/Paid|Collect/);
  });

  it("offers no refund hint and nothing to collect once a fee-due visit is cancelled", async () => {
    const text = await render({ ...base, status: "cancelled" });
    expect(text).not.toMatch(/Refund|Collect|Paid SGD/);
    expect(text).toContain("Nothing was paid");
  });

  it("shows a no-show with a fee due as nothing paid, not as a fee to collect", async () => {
    const text = await render({ ...base, status: "no_show" });
    expect(text).toContain("SGD 30.00 was due at the visit. Nothing was paid.");
    expect(text).not.toMatch(/Collect|Paid SGD/);
    expect(links().map((l) => l.text)).not.toContain("Create a Staff order");
  });

  it("keeps Collect for an attended visit with a fee due", async () => {
    const text = await render({ ...base, status: "attended" });
    expect(text).toContain("Collect SGD 30.00 at the visit");
  });

  it("still points Staff to the Order to refund a cancelled paid-online visit", async () => {
    const text = await render({
      ...base,
      status: "cancelled",
      fee_order_id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      fee_order_number: "2001",
      fee_order_status: "confirmed",
    });
    expect(text).toContain("Refund from the Order");
  });
});

describe("ReadjustmentPanel without appointments-edit", () => {
  const buttons = () => [...container.querySelectorAll("button")].map((b) => b.textContent);

  it("shows the visit but no attended, no-show or cancel actions", async () => {
    const text = await render(base, false);
    expect(text).toContain("Collect SGD 30.00 at the visit");
    expect(buttons()).toEqual([]);
  });

  it("offers the actions to an editor", async () => {
    await render(base, true);
    expect(buttons()).toEqual(expect.arrayContaining(["Mark attended", "No-show", "Cancel booking"]));
  });
});
