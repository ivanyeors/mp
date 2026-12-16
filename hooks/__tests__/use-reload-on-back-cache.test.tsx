// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useReloadOnBackCache } from "../use-reload-on-back-cache";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const reload = vi.fn();
function Page() {
  useReloadOnBackCache(reload);
  return null;
}

const show = (persisted: boolean) => {
  const event = new Event("pageshow") as PageTransitionEvent;
  Object.defineProperty(event, "persisted", { value: persisted });
  window.dispatchEvent(event);
};

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  reload.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Page />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("useReloadOnBackCache", () => {
  it("reloads a page the browser brought back from its back/forward cache", () => {
    show(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("leaves an ordinary page load alone", () => {
    show(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("stops listening once the page is gone", () => {
    act(() => root.unmount());
    show(true);
    expect(reload).not.toHaveBeenCalled();
    root = createRoot(host);
  });
});
