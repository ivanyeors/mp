// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { CartBadge } from "../cart-badge";

type Played = { el: Element; from: number; to: number; finish: () => void; cancelled: boolean };
let played: Played[] = [];
let root: Root;
let host: HTMLElement;

const scaleOf = (frame: Keyframe) => Number(/scale\((.+)\)/.exec(String(frame.transform))![1]);

const show = (count: number) => act(async () => root.render(<CartBadge count={count} className="flex" />));
const finishLast = () => act(async () => played.at(-1)!.finish());
const restingScale = () => {
  const el = host.querySelector("span");
  return el ? played.filter((p) => p.el === el && !p.cancelled).at(-1)?.to : undefined;
};

beforeEach(() => {
  played = [];
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value(this: Element, frames: Keyframe[]) {
      const { promise, resolve, reject } = Promise.withResolvers<void>();
      promise.catch(() => undefined);
      const run: Played = {
        el: this,
        from: scaleOf(frames[0]!),
        to: scaleOf(frames.at(-1)!),
        finish: resolve,
        cancelled: false,
      };
      played.push(run);
      return {
        finished: promise,
        cancel: () => {
          run.cancelled = true;
          reject(new Error("cancelled"));
        },
      };
    },
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  Reflect.deleteProperty(Element.prototype, "animate");
});

it("springs the old number out, then the new one in", async () => {
  await show(2);
  await show(1);
  expect(host.textContent).toBe("2");
  expect(restingScale()).toBe(0);
  await finishLast();
  expect(host.textContent).toBe("1");
  expect(restingScale()).toBe(1);
});

it("brings the badge back when the count returns before it has left", async () => {
  await show(2);
  await show(1);
  const leaving = played.at(-1)!;
  await show(2);
  expect(host.textContent).toBe("2");
  expect(restingScale()).toBe(1);
  await act(async () => leaving.finish());
  expect(host.textContent).toBe("2");
  expect(restingScale()).toBe(1);
});

it("shows the latest count when it changes twice while leaving", async () => {
  await show(2);
  await show(1);
  await show(3);
  expect(played.filter((p) => p.to === 0)).toHaveLength(1);
  await finishLast();
  expect(host.textContent).toBe("3");
  expect(restingScale()).toBe(1);
});

it("still works for the next change after coming back", async () => {
  await show(2);
  await show(1);
  await show(2);
  await show(1);
  await finishLast();
  expect(host.textContent).toBe("1");
  expect(restingScale()).toBe(1);
});

it("is not on screen while the cart is empty", async () => {
  await show(0);
  expect(host.querySelector("span")!.style.display).toBe("none");
  await show(1);
  expect(host.querySelector("span")!.style.display).toBe("");
  await show(0);
  await finishLast();
  expect(host.querySelector("span")!.style.display).toBe("none");
});
