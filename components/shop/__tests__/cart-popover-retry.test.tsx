// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CartItemClient } from "@/lib/types/ecommerce";

const network = vi.hoisted(() => ({ down: true, asked: 0 }));

const nav = vi.hoisted(() => ({ pathname: "/en-sg/shop" }));

vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: () => undefined }) }));
vi.mock("@/lib/warm-up", () => ({ warmUp: () => undefined }));
vi.mock("@/lib/persistent-load", async (original) => {
  const { persistently } = await original<typeof import("@/lib/persistent-load")>();
  return {
    persistently: () =>
      persistently(async () => {
        network.asked += 1;
        if (network.down) throw new Error("ChunkLoadError");
        const { useCart } = await import("@/lib/shop/cart-context");
        return function CartBody() {
          return useCart().isOpen ? <p>cart body</p> : null;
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

const count = () => host.querySelector("output")!.textContent;
const notice = () => document.querySelector("[role=alert]");
const goTo = async (pathname: string) => {
  nav.pathname = pathname;
  history.replaceState(null, "", pathname);
  await act(async () => root.render(ui()));
};
let ui: () => ReactNode;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  localStorage.clear();
  Object.assign(network, { down: true, asked: 0 });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  const { CartProvider, useCart } = await import("@/lib/shop/cart-context");
  const { CartPopover } = await import("../cart-popover");
  const { CartShell } = await import("../cart-shell");
  const { FailedPartNotice } = await import("@/components/ui/failed-part-notice");
  const { isMarketingRoute } = await import("@/lib/routing/is-marketing-route");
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
  ui = () => (
    <CartProvider>
      <QuickAdd />
      {isMarketingRoute(nav.pathname.slice(6)) ? <CartPopover trigger={<button type="button">cart</button>} /> : null}
      <CartShell />
      <FailedPartNotice />
    </CartProvider>
  );
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await goTo("/en-sg/shop");
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("after a failed download says that the item is in the cart, and does not ask for another", async () => {
  await press("Quick add");
  expect(host.textContent).not.toContain("cart body");
  expect(count()).toBe("1");
  expect(notice()!.textContent).toContain("The item is in your cart");
  expect(notice()!.textContent).not.toMatch(/again/i);
});

it("shows the cart on a press of the cart button, with the one item and no notice", async () => {
  await press("Quick add");
  network.down = false;
  await press("cart");
  expect(host.textContent).toContain("cart body");
  expect(count()).toBe("1");
  expect(notice()).toBeNull();
});

it("shows the cart after a second Quick add, which adds a second one", async () => {
  await press("Quick add");
  network.down = false;
  await press("Quick add");
  expect(host.textContent).toContain("cart body");
  expect(count()).toBe("2");
  expect(notice()).toBeNull();
});

it("stays closed when a retry brings the cart, until it is pressed", async () => {
  await press("Quick add");
  network.down = false;
  await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
  expect(notice()).toBeNull();
  expect(host.textContent).not.toContain("cart body");
  await press("cart");
  expect(host.textContent).toContain("cart body");
});

it("says that the cart did not load when it is the cart that was pressed", async () => {
  await press("cart");
  expect(notice()!.textContent).toContain("Try again");
});

it("asks for nothing and says nothing on a page without a header", async () => {
  await goTo("/en-sg/mp-maker");
  network.asked = 0;
  await press("Quick add");
  await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
  expect(count()).toBe("1");
  expect(network.asked).toBe(0);
  expect(notice()).toBeNull();
});

it("after an add on a page without a header, opens on the next page with one", async () => {
  await goTo("/en-sg/mp-maker");
  await press("Quick add");
  network.down = false;
  await goTo("/en-sg/shop");
  await act(async () => void (await vi.advanceTimersByTimeAsync(50)));
  expect(host.textContent).toContain("cart body");
});

it("or says there that the item is in the cart, and opens only when pressed", async () => {
  await goTo("/en-sg/mp-maker");
  await press("Quick add");
  await goTo("/en-sg/shop");
  await act(async () => void (await vi.advanceTimersByTimeAsync(50)));
  expect(notice()!.textContent).toContain("The item is in your cart");
  network.down = false;
  await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
  expect(host.textContent).not.toContain("cart body");
  await press("cart");
  expect(host.textContent).toContain("cart body");
});
