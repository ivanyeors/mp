// @vitest-environment jsdom
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const at = vi.hoisted(() => ({ pathname: "/en-sg/shop", refresh: vi.fn(), loadAgain: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => at.pathname, useRouter: () => at }));

import { FollowedLinks } from "@/components/followed-links";
import { SkeletonOnClick } from "@/components/skeletons/skeleton-on-click";
import { failedPageMarker, type FailedPage } from "@/lib/routing/failed-page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: ReactNode;
const skeleton = () => document.querySelector("[data-page-skeleton]");
const render = () =>
  act(() =>
    root.render(
      <StrictMode>
        <FollowedLinks loadAgain={at.loadAgain}>
          <SkeletonOnClick />
          {page}
        </FollowedLinks>
      </StrictMode>,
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
  at.loadAgain.mockClear();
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

  it("waits for the next page when it leaves a 404: refreshing a 404 loads that address again and loses the click", async () => {
    vi.useRealTimers();
    at.pathname = "/en-sg/settings/no-such-page";
    open(at.pathname);
    const html = '<div data-failed-page="not-found"></div><a href="/en-sg/account">Account</a>';
    click(html);
    expect(at.refresh).not.toHaveBeenCalled();
    open("/en-sg/account", null);
    await vi.waitFor(() => expect(at.refresh).toHaveBeenCalledOnce());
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

  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const show = (address: string, kind: FailedPage | null) => open(address, kind ? <p key={address} {...failedPageMarker(kind)} /> : <p key={address} />);
  const link = (address: string) => `<a href="${address}">Go</a>`;
  const back = async (address: string, kind: FailedPage | null) => {
    window.history.replaceState(null, "", address);
    act(() => void window.dispatchEvent(new PopStateEvent("popstate")));
    show(address, kind);
    await pass(100);
  };
  const openedByAddress = (address: string, kind: FailedPage) => {
    act(() => root.unmount());
    root = createRoot(document.body.appendChild(document.createElement("div")));
    show(address, kind);
  };
  function clickOnShownPage(address: string) {
    const inPage = document.createElement("a");
    inPage.href = address;
    inPage.addEventListener("click", (event) => event.preventDefault());
    document.querySelector("p")!.append(inPage);
    act(() => inPage.click());
  }

  it("is asked for once more when a link led to it, after the second the server keeps a failure", async () => {
    click(link("/en-sg/shop"), "a");
    open("/en-sg/faq", null);
    click(link("/en-sg/shop"), "a");
    show("/en-sg/shop", "error");
    await pass(1000);
    expect(answer).not.toHaveBeenCalled();
    await pass(1000);
    expect(answer).toHaveBeenCalledTimes(1);
    expect(at.refresh).toHaveBeenCalledTimes(1);
    await pass(120_000);
    expect(answer).toHaveBeenCalledTimes(1);
    expect(at.refresh).toHaveBeenCalledTimes(1);
  });

  it("is loaded again when it was not found and is there now: Next keeps its not-found page through a refresh", async () => {
    click(POUCH);
    show("/en-sg/shop/travel-pouch", "not-found");
    await pass(2000);
    expect(at.loadAgain).toHaveBeenCalledTimes(1);
    expect(at.refresh).not.toHaveBeenCalled();
  });

  it("is left alone when the server still has no such page", async () => {
    answer.mockResolvedValue({ ok: false });
    click(POUCH);
    show("/en-sg/shop/travel-pouch", "not-found");
    await pass(120_000);
    expect(answer).toHaveBeenCalledTimes(1);
    expect(at.loadAgain).not.toHaveBeenCalled();
    expect(at.refresh).not.toHaveBeenCalled();
  });

  it.each([
    ["/en-sg/settings/campaigns/gone", "/en-sg/settings/campaigns"],
    ["/en-sg/account/orders/gone", "/en-sg/shop/cart"],
    ["/en-sg/shop/gone?variant=v1", "/en-sg/shop/cart"],
    ["/en-sg/nope", "/en-sg/shop/cart"],
  ])(
    "is taken at its word at %s, which no saved copy answers",
    async (address, next) => {
      click(link(address));
      show(address, "not-found");
      await pass(120_000);
      clickOnShownPage(next);
      show(next, null);
      await pass(120_000);
      expect(answer).not.toHaveBeenCalled();
      expect(at.loadAgain).not.toHaveBeenCalled();
      expect(at.refresh).not.toHaveBeenCalled();
    },
  );

  it("empties the tab's copies when it is left by a link, once the next page is open", async () => {
    show("/en-sg/shop/travel-pouch", "not-found");
    clickOnShownPage("/en-sg/shop");
    await pass(500);
    expect(at.refresh).not.toHaveBeenCalled();
    show("/en-sg/shop", null);
    await pass(100);
    expect(at.refresh).toHaveBeenCalledTimes(1);
    await pass(120_000);
    expect(at.refresh).toHaveBeenCalledTimes(1);
  });

  it("empties nothing when a page that is really gone is left: the server is asked, and still has no such page", async () => {
    answer.mockResolvedValue({ ok: false });
    openedByAddress("/en-sg/shop/travel-pouch", "not-found");
    await back("/en-sg/shop", null);
    await pass(120_000);
    expect(answer.mock.calls).toEqual([["/en-sg/shop/travel-pouch", { method: "HEAD" }]]);
    expect(at.refresh).not.toHaveBeenCalled();
  });

  it("empties them at a later move when the server was still failing at the first", async () => {
    answer.mockResolvedValueOnce({ ok: false });
    openedByAddress("/en-sg/shop/travel-pouch", "not-found");
    await back("/en-sg/shop", null);
    expect(at.refresh).not.toHaveBeenCalled();
    clickOnShownPage("/en-sg/faq");
    show("/en-sg/faq", null);
    await pass(100);
    expect(at.refresh).toHaveBeenCalledTimes(1);
  });

  it("empties them without asking when it was the shop's error, which answers 200", async () => {
    openedByAddress("/en-sg/shop", "error");
    await back("/en-sg/faq", null);
    expect(answer).not.toHaveBeenCalled();
    expect(at.refresh).toHaveBeenCalledTimes(1);
  });

  it("hears Back before Next does on every page: Chrome calls the listeners in the order they were added, and Next's takes the page away", async () => {
    const nextTakesPageAway = () => show("/en-sg/shop", null);
    window.addEventListener("popstate", nextTakesPageAway);
    click(POUCH);
    show("/en-sg/shop/travel-pouch", "not-found");
    await pass(100);
    window.history.replaceState(null, "", "/en-sg/shop");
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.removeEventListener("popstate", nextTakesPageAway);
    await pass(100);
    expect(at.refresh).toHaveBeenCalledTimes(1);
  });

  it("empties them when it is left by Back", async () => {
    openedByAddress("/en-sg/shop/travel-pouch", "not-found");
    await back("/en-sg/shop", null);
    expect(at.refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["Back, though a link was followed before", async () => {
      click(link("/en-sg/shop/cart"));
      show("/en-sg/shop/cart", null);
      await pass(5000);
      await back("/en-sg/shop/travel-pouch", "not-found");
    }],
    ["its address", async () => show("/en-sg/shop/travel-pouch", "not-found")],
    ["a link to a place on the same page", async () => {
      show("/en-sg/shop/travel-pouch", "not-found");
      clickOnShownPage("/en-sg/shop/travel-pouch#reviews");
    }],
  ])("is not asked for again when what led to it was %s", async (_name, arrive) => {
    await arrive();
    await pass(120_000);
    expect(answer).not.toHaveBeenCalled();
    expect(at.refresh).not.toHaveBeenCalled();
  });
});

it("is around the whole site, the dock's Home link and the Admin Panel included", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync("components/site-document.tsx", "utf8");
  const inside = source.slice(source.indexOf("<FollowedLinks>"), source.indexOf("</FollowedLinks>"));
  for (const part of ["<HomeHeader />", "{children}", "<MarketingFooter", "<AppDock />"]) expect(inside).toContain(part);
});
