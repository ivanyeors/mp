// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/settings/orders" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

const { TopLoadingBar } = await import("@/components/ui/top-loading-bar");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * The bar measures where the sidebar header sits on mount and again on every
 * route change, coalesced onto one animation frame per burst.
 */
describe("TopLoadingBar offsets", () => {
  afterEach(() => vi.restoreAllMocks());

  it("schedules one measurement on mount and one per route change", () => {
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    const flush = () => act(() => frames.splice(0).forEach((cb) => cb(0)));

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<TopLoadingBar />));
    expect(raf).toHaveBeenCalledTimes(1);
    flush();

    nav.pathname = "/settings/inventory";
    act(() => root.render(<TopLoadingBar />));
    expect(raf).toHaveBeenCalledTimes(2);
    flush();

    // A re-render on the same route measures nothing.
    act(() => root.render(<TopLoadingBar />));
    expect(raf).toHaveBeenCalledTimes(2);

    act(() => root.unmount());
  });
});

describe("TopLoadingBar while scrolled", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("sits under the header at the top of the page and pins to the screen top once the header scrolls away", async () => {
    vi.useFakeTimers();
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    const scrollTo = (bottom: number) => {
      headerBottom = bottom;
      act(() => document.dispatchEvent(new Event("scroll")));
      act(() => frames.splice(0).forEach((cb) => cb(0)));
    };
    const { incrementActiveApiRequests, decrementActiveApiRequests } = await import("@/lib/request-progress");

    document.body.innerHTML = '<main data-slot="sidebar-inset"><header></header></main>';
    const header = document.querySelector("header")!;
    let headerBottom = 56;
    header.getBoundingClientRect = () => ({ bottom: headerBottom }) as DOMRect;

    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<TopLoadingBar />));

    act(() => incrementActiveApiRequests());
    act(() => vi.advanceTimersByTime(200));
    const bar = () => host.querySelector<HTMLElement>(".mp-top-loading-container")!;
    expect(bar().style.top).toBe("max(var(--safe-top), 56px)");

    scrollTo(-400);
    expect(bar().style.top).toBe("max(var(--safe-top), 0px)");

    scrollTo(56);
    expect(bar().style.top).toBe("max(var(--safe-top), 56px)");

    act(() => decrementActiveApiRequests());
    act(() => root.unmount());
  });
});
