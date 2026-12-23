// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CartItemClient } from "@/lib/types/ecommerce";

const network = vi.hoisted(() => ({ down: true }));

vi.mock("next/navigation", () => ({ usePathname: () => "/en-sg/shop" }));
vi.mock("@/lib/warm-up", () => ({ warmUp: () => undefined }));
vi.mock("@/lib/persistent-load", async (original) => {
  const { persistently } = await original<typeof import("@/lib/persistent-load")>();
  return {
    persistently: () =>
      persistently(async () => {
        if (network.down) throw new Error("ChunkLoadError");
        return function CartBody() {
          return <p>cart body</p>;
        };
      }),
  };
});

let root: Root;
let host: HTMLElement;

const press = (name: string) =>
  act(async () => {
    const button = [...host.querySelectorAll("button")].find((el) => el.textContent === name)!;
    button.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    button.click();
    await vi.advanceTimersByTimeAsync(50);
  });

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  localStorage.clear();
  network.down = true;
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const { CartProvider, useCart } = await import("@/lib/shop/cart-context");
  const { CartPopover } = await import("../cart-popover");
  const item = { variantId: "v1", quantity: 1, price: 60 } as unknown as CartItemClient;
  const QuickAdd = () => {
    const { addItem, itemCount } = useCart();
    return (
      <>
        <button onClick={() => addItem(item)}>Quick add</button>
        <output>{itemCount}</output>
      </>
    );
  };
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root.render(
      <CartProvider>
        <QuickAdd />
        <CartPopover trigger={<button type="button">cart</button>} />
      </CartProvider>,
    ),
  );
  await press("Quick add");
  expect(host.textContent).not.toContain("cart body");
  expect(host.querySelector("output")!.textContent).toBe("1");
  network.down = false;
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([
  ["click", "cart", "1"],
  ["Quick add", "Quick add", "2"],
])("opens on the next %s after a failed download, and the item is kept", async (_action, button, count) => {
  await press(button);
  expect(host.textContent).toContain("cart body");
  expect(host.querySelector("output")!.textContent).toBe(count);
});
