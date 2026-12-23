// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const at = vi.hoisted(() => ({ pathname: "/en-sg/shop", refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => at.pathname, useRouter: () => at }));

import { AskAgainOnArrival } from "@/components/ask-again-on-arrival";
import { FollowedLinks } from "@/components/followed-links";
import { SkeletonOnClick } from "@/components/skeletons/skeleton-on-click";
import { takeArrivalByLink } from "@/lib/routing/followed-link";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: ReactNode;
const skeleton = () => document.querySelector("[data-page-skeleton]");
const render = () =>
  act(() =>
    root.render(
      <FollowedLinks>
        <SkeletonOnClick />
        {page}
      </FollowedLinks>,
    ),
  );

function open(pathname: string, content: ReactNode = page) {
  at.pathname = pathname;
  page = content;
  window.history.replaceState(null, "", pathname);
  render();
}

function click(html: string, target = "a", init: MouseEventInit = {}) {
  open(at.pathname, <div onClick={(event) => event.preventDefault()} dangerouslySetInnerHTML={{ __html: html }} />);
  act(() => void document.querySelector(target)!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init })));
}
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  at.refresh.mockClear();
  takeArrivalByLink();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  open("/en-sg/shop", null);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const POUCH = '<a href="/en-sg/shop/travel-pouch">Pouch</a>';

describe("a followed link that has to wait", () => {
  it("shows the product skeleton after a moment, and takes it away when the page arrives", () => {
    click(POUCH);
    expect(skeleton()).toBeNull();
    wait(150);
    expect(skeleton()).not.toBeNull();
    open("/en-sg/shop/travel-pouch");
    expect(skeleton()).toBeNull();
    open("/en-sg/account");
    expect(skeleton()).toBeNull();
  });

  it("never shows for a page that is already there, nor when the first page is opened again", () => {
    click(POUCH);
    open("/en-sg/shop/travel-pouch");
    wait(500);
    expect(skeleton()).toBeNull();
    open("/en-sg/shop");
    expect(skeleton()).toBeNull();
  });

  it("goes away when the visitor presses Back instead of waiting, though the address keeps its path", () => {
    click(POUCH);
    wait(150);
    expect(skeleton()).not.toBeNull();
    act(() => void window.dispatchEvent(new PopStateEvent("popstate")));
    expect(skeleton()).toBeNull();
    wait(500);
    expect(skeleton()).toBeNull();
  });

  it.each([
    ["the add button on a product card", '<a href="/en-sg/shop/travel-pouch"><button>Add</button></a>', "button"],
    ["the page already open", '<a href="/en-sg/shop?sort=title">Sort</a>', "a"],
    ["the cart, which has no skeleton", '<a href="/en-sg/shop/cart">Cart</a>', "a"],
    ["another site", '<a href="https://example.com/shop/x">Out</a>', "a"],
  ])("shows nothing for %s", (_name, html, target) => {
    click(html, target);
    wait(500);
    expect(skeleton()).toBeNull();
  });
});

describe("Staff leaving the Admin Panel by a link", () => {
  beforeEach(() => open("/en-sg/settings/products", null));

  it.each(["/en-sg", "/en-sg/shop", "/en-sg/settingsx"])("empties the tab's copies on the way to %s", (href) => {
    click(`<a href="${href}">Out</a>`);
    expect(at.refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["another Admin Panel page", '<a href="/en-sg/settings/orders">Orders</a>', {}],
    ["a new tab by Cmd-click", '<a href="/en-sg/shop">Shop</a>', { metaKey: true }],
    ["a new tab by Ctrl-click", '<a href="/en-sg/shop">Shop</a>', { ctrlKey: true }],
    ["a new window by Shift-click", '<a href="/en-sg/shop">Shop</a>', { shiftKey: true }],
    ["a middle click", '<a href="/en-sg/shop">Shop</a>', { button: 1 }],
    ["a link that opens a new tab", '<a href="/en-sg/shop" target="_blank">Shop</a>', {}],
    ["a download", '<a href="/files/x.csv" download>CSV</a>', {}],
    ["an export from the API", '<a href="/api/orders/export">Export</a>', {}],
    ["another site", '<a href="https://example.com/">Out</a>', {}],
  ])("asks for nothing on %s", (_name, html, init) => {
    click(html, "a", init);
    expect(at.refresh).not.toHaveBeenCalled();
  });

  it("asks for nothing when a visitor follows a link on a public page", () => {
    open("/en-sg/shop", null);
    click(POUCH);
    expect(at.refresh).not.toHaveBeenCalled();
  });
});

describe("a page that shows a failure", () => {
  const answer = vi.fn();
  beforeEach(() => {
    answer.mockReset().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", answer);
  });
  afterEach(() => vi.unstubAllGlobals());
  const waitForAnswer = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const failed = () => open("/en-sg/shop/travel-pouch", <AskAgainOnArrival />);

  it("asks the server again, once, when a link led to it, after the second the server keeps a failure", async () => {
    click(POUCH);
    failed();
    await waitForAnswer(1000);
    expect(answer).not.toHaveBeenCalled();
    await waitForAnswer(1000);
    expect(at.refresh).toHaveBeenCalledTimes(1);
    render();
    await waitForAnswer(60_000);
    expect(at.refresh).toHaveBeenCalledTimes(1);
  });

  it("loads the document when a page that was not found is there now: Next keeps its not-found page through a refresh", async () => {
    const reload = vi.fn();
    click(POUCH);
    open("/en-sg/shop/travel-pouch", <AskAgainOnArrival notFoundPage reload={reload} />);
    await waitForAnswer(2000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(at.refresh).not.toHaveBeenCalled();
  });

  it("leaves a page that really is not found alone: Next would load the whole document again", async () => {
    answer.mockResolvedValue({ ok: false });
    click(POUCH);
    failed();
    await waitForAnswer(60_000);
    expect(answer).toHaveBeenCalledTimes(1);
    expect(at.refresh).not.toHaveBeenCalled();
  });

  it("does not when it was opened by its address, so it cannot ask for ever", () => {
    failed();
    wait(60_000);
    expect(at.refresh).not.toHaveBeenCalled();
  });

  it("empties the tab's copies when it is left, before it asked or without asking", () => {
    failed();
    open("/en-sg/shop", null);
    expect(at.refresh).toHaveBeenCalledTimes(1);
    wait(60_000);
    expect(at.refresh).toHaveBeenCalledTimes(1);
  });
});

it("is around the whole site, the dock's Home link and the Admin Panel included", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync("components/site-document.tsx", "utf8");
  const inside = source.slice(source.indexOf("<FollowedLinks>"), source.indexOf("</FollowedLinks>"));
  for (const part of ["<HomeHeader />", "{children}", "<MarketingFooter", "<AppDock />"]) expect(inside).toContain(part);
});
