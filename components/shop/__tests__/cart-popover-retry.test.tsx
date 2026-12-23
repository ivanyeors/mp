// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const cart = vi.hoisted(() => ({ isOpen: false, itemCount: 0, toggleCart: vi.fn() }));
const network = vi.hoisted(() => ({ down: true, tries: 0 }));

vi.mock("next/navigation", () => ({ usePathname: () => "/en-sg/shop" }));
vi.mock("@/lib/shop/cart-context", () => ({ useCart: () => cart }));
vi.mock("@/lib/warm-up", () => ({ warmUp: () => undefined }));
vi.mock("@/lib/persistent-load", async (original) => {
  const { persistently } = await original<typeof import("@/lib/persistent-load")>();
  return {
    persistently: () =>
      persistently(async () => {
        network.tries += 1;
        if (network.down) throw new Error("ChunkLoadError");
        return { CartPopoverBody: () => <p>cart body</p> };
      }),
  };
});

let root: Root;
let host: HTMLElement;
let CartPopover: typeof import("../cart-popover").CartPopover;

const render = () =>
  act(async () => {
    root.render(<CartPopover trigger={<button type="button">cart</button>} />);
    await vi.advanceTimersByTimeAsync(0);
  });

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  Object.assign(cart, { isOpen: false, itemCount: 0 });
  Object.assign(network, { down: true, tries: 0 });
  ({ CartPopover } = await import("../cart-popover"));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await render();
  cart.isOpen = true;
  await render();
  expect(network.tries).toBe(1);
  expect(host.textContent).toBe("cart");
  network.down = false;
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

it("opens on the next click after a failed download", async () => {
  await act(async () => {
    host.querySelector("button")!.click();
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(host.textContent).toContain("cart body");
});

it("opens on the next Quick add after a failed download", async () => {
  window.dispatchEvent(new Event("pointerdown"));
  cart.itemCount = 1;
  await render();
  expect(host.textContent).toContain("cart body");
});
