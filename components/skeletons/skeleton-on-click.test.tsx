// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const at = vi.hoisted(() => ({ pathname: "/en-sg/shop" }));
vi.mock("next/navigation", () => ({ usePathname: () => at.pathname }));

import { SkeletonOnClick } from "./skeleton-on-click";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const skeleton = () => document.querySelector("[data-page-skeleton]");
const render = () => act(() => root.render(<SkeletonOnClick />));

function click(html: string, target: string, routed = true) {
  const box = document.createElement("div");
  box.innerHTML = html;
  if (routed) box.addEventListener("click", (e) => e.preventDefault());
  document.body.append(box);
  act(() => void box.querySelector(target)!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
}
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  at.pathname = "/en-sg/shop";
  window.history.replaceState(null, "", at.pathname);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  render();
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("a followed link that has to wait", () => {
  it("shows the product skeleton after a moment, and takes it away when the page arrives", () => {
    click('<a href="/en-sg/shop/travel-pouch">Pouch</a>', "a");
    expect(skeleton()).toBeNull();
    wait(150);
    expect(skeleton()).not.toBeNull();
    at.pathname = "/en-sg/shop/travel-pouch";
    render();
    expect(skeleton()).toBeNull();
    at.pathname = "/en-sg/account";
    render();
    expect(skeleton()).toBeNull();
  });

  it("never shows for a page that is already there", () => {
    click('<a href="/en-sg/shop/travel-pouch">Pouch</a>', "a");
    at.pathname = "/en-sg/shop/travel-pouch";
    window.history.replaceState(null, "", at.pathname);
    render();
    wait(500);
    expect(skeleton()).toBeNull();
  });

  it.each([
    ["the add button on a product card", '<a href="/en-sg/shop/travel-pouch"><button>Add</button></a>', "button", true],
    ["the page already open", '<a href="/en-sg/shop?sort=title">Sort</a>', "a", true],
    ["the cart, which has no skeleton", '<a href="/en-sg/shop/cart">Cart</a>', "a", true],
    ["another site", '<a href="https://example.com/shop/x">Out</a>', "a", true],
  ])("shows nothing for %s", (_name, html, target, routed) => {
    click(html, target, routed);
    wait(500);
    expect(skeleton()).toBeNull();
  });
});
