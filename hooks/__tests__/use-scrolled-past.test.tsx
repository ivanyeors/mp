// @vitest-environment jsdom
import { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useScrolledPast } from "../use-scrolled-past";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Watch = { report: (...entries: Array<[isIntersecting: boolean, bottom: number]>) => void; live: boolean };
let watches: Watch[] = [];
class FakeIntersectionObserver {
  private watch: Watch;
  constructor(callback: IntersectionObserverCallback) {
    this.watch = {
      live: true,
      report: (...entries) =>
        callback(
          entries.map(([isIntersecting, bottom]) => ({ isIntersecting, boundingClientRect: { bottom } }) as IntersectionObserverEntry),
          this as unknown as IntersectionObserver,
        ),
    };
    watches.push(this.watch);
  }
  observe() {}
  unobserve() {}
  disconnect() {
    this.watch.live = false;
  }
}

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  watches = [];
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function Probe({ show = true }: { show?: boolean }) {
  const [ref, past] = useScrolledPast<HTMLDivElement>();
  return (
    <>
      <output>{String(past)}</output>
      {show && <div ref={ref} />}
    </>
  );
}
const shown = () => host.querySelector("output")!.textContent;
const live = () => watches.filter((w) => w.live);

describe("useScrolledPast", () => {
  it("is true only once the element has left above the screen", () => {
    act(() => root.render(<Probe />));
    expect(shown()).toBe("false");
    act(() => live()[0]!.report([false, -4]));
    expect(shown()).toBe("true");
    act(() => live()[0]!.report([true, 12]));
    expect(shown()).toBe("false");
  });

  it("is false while the element is below the screen", () => {
    act(() => root.render(<Probe />));
    act(() => live()[0]!.report([false, 900]));
    expect(shown()).toBe("false");
  });

  it("follows the newest of several crossings delivered together", () => {
    act(() => root.render(<Probe />));
    act(() => live()[0]!.report([false, -4], [true, 12]));
    expect(shown()).toBe("false");
    act(() => live()[0]!.report([true, 12], [false, -4]));
    expect(shown()).toBe("true");
  });

  it("goes back to false and stops watching when the element goes", () => {
    act(() => root.render(<Probe />));
    act(() => live()[0]!.report([false, -4]));
    act(() => root.render(<Probe show={false} />));
    expect(shown()).toBe("false");
    expect(live()).toEqual([]);
  });

  it("stops watching when the component unmounts, in Strict Mode too", () => {
    act(() =>
      root.render(
        <StrictMode>
          <Probe />
        </StrictMode>,
      ),
    );
    expect(live()).toHaveLength(1);
    act(() => root.render(null));
    expect(live()).toEqual([]);
  });
});
