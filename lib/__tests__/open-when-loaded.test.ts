// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { persistently } from "../persistent-load";
import { failedPart } from "../failed-part";
import { LONGEST_WAIT_MS, SCROLLED_ON_PX, openWhenLoaded } from "../open-when-loaded";

const network = { down: true, onLine: true };
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const slowPart = () => {
  let finish: (error?: Error) => void = () => undefined;
  const part = persistently(
    () => new Promise<string>((resolve, reject) => (finish = (error) => (error ? reject(error) : resolve("part")))),
  );
  const open = vi.fn();
  return { part, open, ask: () => openWhenLoaded([part], open), finish: (error?: Error) => finish(error) };
};
const press = (event: string) => window.dispatchEvent(new Event(event));
const scrollBy = (px: number) => {
  Object.assign(window, { scrollY: window.scrollY + px });
  press("scroll");
};

function aPart() {
  const part = persistently(async () => {
    if (network.down) throw new Error("ChunkLoadError");
    return "part";
  });
  const open = vi.fn();
  return { part, open, ask: () => openWhenLoaded([part], open) };
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(network, { down: true, onLine: true });
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => network.onLine);
  history.replaceState(null, "", "/en-sg/faq");
  failedPart.dismiss();
});
afterEach(() => {
  press("pointerdown");
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("opens at once when the part is there", async () => {
  network.down = false;
  const { part, open, ask } = aPart();
  await part();
  ask();
  expect(open).toHaveBeenCalledOnce();
});

it.each([6000, LONGEST_WAIT_MS - 1])("opens without a word when its download takes %i ms", async (ms) => {
  const { open, ask, finish } = slowPart();
  ask();
  await pass(ms);
  expect(failedPart.current()).toBeNull();
  expect(open).not.toHaveBeenCalled();
  finish();
  await pass();
  expect(open).toHaveBeenCalledOnce();
  expect(failedPart.current()).toBeNull();
});

it("opens with a download that was already on its way", async () => {
  const { part, open, ask, finish } = slowPart();
  void part();
  await pass(3000);
  ask();
  finish();
  await pass();
  expect(open).toHaveBeenCalledOnce();
});

it("counts a download that is still running at the limit as failed, and never opens it", async () => {
  const { open, ask, finish } = slowPart();
  ask();
  await pass(LONGEST_WAIT_MS);
  expect(failedPart.current()).toMatchObject({ text: "asked" });
  finish();
  await pass();
  expect(failedPart.current()).toBeNull();
  expect(open).not.toHaveBeenCalled();
});

it.each([true, false])("says that the part did not load at once, online: %s", async (onLine) => {
  network.onLine = onLine;
  const { ask } = aPart();
  ask();
  await pass();
  expect(failedPart.current()).toMatchObject({ pathname: "/en-sg/faq", text: "asked" });
});

it("says so once: a retry that fails later does not bring the notice back", async () => {
  const { ask } = aPart();
  ask();
  await pass();
  failedPart.dismiss();
  await pass(5 * 60_000);
  expect(failedPart.current()).toBeNull();
});

it("a retry that works clears the notice and opens nothing; the next press opens", async () => {
  const { part, open, ask } = aPart();
  ask();
  await pass();
  network.down = false;
  await pass(1000);
  expect(part.value).toBe("part");
  expect(failedPart.current()).toBeNull();
  expect(open).not.toHaveBeenCalled();
  press("pointerdown");
  ask();
  expect(open).toHaveBeenCalledOnce();
});

it("being back online opens nothing; the next press opens", async () => {
  network.onLine = false;
  const { part, open, ask } = aPart();
  ask();
  await pass();
  Object.assign(network, { down: false, onLine: true });
  press("online");
  await pass();
  expect(part.value).toBe("part");
  expect(open).not.toHaveBeenCalled();
  ask();
  expect(open).toHaveBeenCalledOnce();
});

it("the next press opens though no retry has worked yet", async () => {
  const { open, ask } = aPart();
  ask();
  await pass();
  network.down = false;
  press("pointerdown");
  ask();
  await pass();
  expect(open).toHaveBeenCalledOnce();
  expect(failedPart.current()).toBeNull();
});

it.each(["pointerdown", "keydown", "wheel"])("a %s after the press: neither opens nor says anything", async (action) => {
  for (const error of [undefined, new Error("ChunkLoadError")]) {
    const { open, ask, finish } = slowPart();
    ask();
    press(action);
    finish(error);
    await pass(LONGEST_WAIT_MS);
    expect(open).not.toHaveBeenCalled();
    expect(failedPart.current()).toBeNull();
  }
});

it.each([
  [SCROLLED_ON_PX, 0],
  [-SCROLLED_ON_PX, 0],
  [0, 1],
])("a scroll by %i px after the press: opens %i times", async (px, times) => {
  Object.assign(window, { scrollY: 900 });
  const { open, ask, finish } = slowPart();
  ask();
  scrollBy(px);
  finish();
  await pass();
  expect(open).toHaveBeenCalledTimes(times);
});

it("on another page it neither opens nor says anything", async () => {
  for (const error of [undefined, new Error("ChunkLoadError")]) {
    history.replaceState(null, "", "/en-sg/faq");
    const { open, ask, finish } = slowPart();
    ask();
    history.replaceState(null, "", "/en-sg/shop");
    finish(error);
    await pass();
    expect(open).not.toHaveBeenCalled();
    expect(failedPart.current()).toBeNull();
  }
});

it("opens only the part asked for last", async () => {
  const first = slowPart();
  const second = slowPart();
  first.ask();
  second.ask();
  first.finish();
  second.finish();
  await pass();
  expect(first.open).not.toHaveBeenCalled();
  expect(second.open).toHaveBeenCalledOnce();
});

it("a second press during the download opens once", async () => {
  const { open, ask, finish } = slowPart();
  ask();
  await pass(3000);
  press("pointerdown");
  ask();
  finish();
  await pass();
  expect(open).toHaveBeenCalledOnce();
});

it("waits for every part it needs, and fails with any", async () => {
  const one = slowPart();
  const other = slowPart();
  const open = vi.fn();
  openWhenLoaded([one.part, other.part], open);
  one.finish();
  await pass();
  expect(open).not.toHaveBeenCalled();
  other.finish(new Error("ChunkLoadError"));
  await pass();
  expect(open).not.toHaveBeenCalled();
  expect(failedPart.current()).not.toBeNull();
});

it("says nothing about a part that only failed in the background", async () => {
  const { part } = aPart();
  void part();
  await pass(5 * 60_000);
  expect(failedPart.current()).toBeNull();
});
