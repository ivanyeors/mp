// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { persistently } from "../persistent-load";
import { failedPart, tellIfLate } from "../failed-part";
import { OPEN_WITHIN_MS, SCROLLED_ON_PX, openWhenLoaded } from "../open-when-loaded";

const network = { down: true, onLine: true };
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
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

it("opens when a retry brings the part and the visitor has done nothing else", async () => {
  const { open, ask } = aPart();
  ask();
  await pass();
  network.down = false;
  await pass(1000);
  expect(open).toHaveBeenCalledOnce();
});

it.each(["pointerdown", "keydown", "wheel"])("stays closed when a %s came after the request", async (action) => {
  const { part, open, ask } = aPart();
  ask();
  await pass();
  press(action);
  network.down = false;
  await pass(60_000);
  expect(part.value).toBe("part");
  expect(open).not.toHaveBeenCalled();
});

it.each([SCROLLED_ON_PX, -SCROLLED_ON_PX])("stays closed when the page was scrolled by %i px after the request", async (px) => {
  Object.assign(window, { scrollY: 900 });
  const { open, ask } = aPart();
  ask();
  await pass();
  scrollBy(px);
  network.down = false;
  await pass(60_000);
  expect(open).not.toHaveBeenCalled();
});

it("opens after the last scroll event of a scroll that ended with the press", async () => {
  Object.assign(window, { scrollY: 900 });
  const { open, ask } = aPart();
  ask();
  scrollBy(0);
  await pass();
  network.down = false;
  await pass(1000);
  expect(open).toHaveBeenCalledOnce();
});

it("stays closed on another page", async () => {
  const { open, ask } = aPart();
  ask();
  await pass();
  history.replaceState(null, "", "/en-sg/shop");
  network.down = false;
  await pass(60_000);
  expect(open).not.toHaveBeenCalled();
});

it("opens only the part asked for last", async () => {
  const first = aPart();
  const second = aPart();
  first.ask();
  second.ask();
  await pass();
  network.down = false;
  await pass(60_000);
  expect(first.open).not.toHaveBeenCalled();
  expect(second.open).toHaveBeenCalledOnce();
});

it("opens once when the part arrives between the press and the click of a second tap", async () => {
  const { open, ask } = aPart();
  ask();
  await pass();
  network.down = false;
  press("pointerdown");
  await pass(1000);
  expect(open).not.toHaveBeenCalled();
  ask();
  await pass(60_000);
  expect(open).toHaveBeenCalledOnce();
});

it("gives up on opening after a few seconds, though the visitor did nothing", async () => {
  const { part, open, ask } = aPart();
  ask();
  await pass(OPEN_WITHIN_MS);
  network.down = false;
  await pass(60_000);
  expect(part.value).toBe("part");
  expect(open).not.toHaveBeenCalled();
});

it("does not open minutes later because the browser is back online", async () => {
  network.onLine = false;
  const { part, open, ask } = aPart();
  ask();
  await pass(5 * 60_000);
  Object.assign(network, { down: false, onLine: true });
  press("online");
  await pass();
  expect(part.value).toBe("part");
  expect(open).not.toHaveBeenCalled();
});

it("says so when a download that has not failed takes too long, until it is there", async () => {
  let finish: (part: string) => void = () => undefined;
  const open = vi.fn();
  openWhenLoaded([persistently(() => new Promise<string>((resolve) => (finish = resolve)))], open);
  await pass(OPEN_WITHIN_MS - 1);
  expect(failedPart.current()).toBeNull();
  await pass(1);
  expect(failedPart.current()).toMatchObject({ text: "asked" });
  finish("part");
  await pass();
  expect(failedPart.current()).toBeNull();
  expect(open).not.toHaveBeenCalled();
});

it.each(["pointerdown", "wheel"])("says nothing about a request that fails after a %s", async (action) => {
  let fail: (error: Error) => void = () => undefined;
  openWhenLoaded([persistently(() => new Promise((_, reject) => (fail = reject)))], () => undefined);
  press(action);
  fail(new Error("ChunkLoadError"));
  await pass(60_000);
  expect(failedPart.current()).toBeNull();
});

it("waits for every part it needs", async () => {
  const one = aPart();
  const other = aPart();
  network.down = false;
  await one.part();
  network.down = true;
  openWhenLoaded([one.part, other.part], one.open);
  await pass();
  expect(one.open).not.toHaveBeenCalled();
  network.down = false;
  await pass(1000);
  expect(one.open).toHaveBeenCalledOnce();
});

it("says that the part did not load, until it opens", async () => {
  const { ask } = aPart();
  ask();
  await pass();
  expect(failedPart.current()).toMatchObject({ pathname: "/en-sg/faq", text: "asked" });
  network.down = false;
  await pass(1000);
  expect(failedPart.current()).toBeNull();
});

it("says nothing while the browser is offline, and opens on reconnecting", async () => {
  network.onLine = false;
  const { open, ask } = aPart();
  ask();
  await pass();
  expect(failedPart.current()).toBeNull();
  Object.assign(network, { down: false, onLine: true });
  press("online");
  await pass();
  expect(open).toHaveBeenCalledOnce();
});

it("says nothing about a part that only failed in the background", async () => {
  const { part } = aPart();
  void part();
  await pass(60_000);
  expect(failedPart.current()).toBeNull();
});

it("stops saying it when the part arrives by itself, though the visitor moved on", async () => {
  const { open, ask } = aPart();
  ask();
  await pass();
  press("pointerdown");
  expect(failedPart.current()).not.toBeNull();
  network.down = false;
  await pass(1000);
  expect(failedPart.current()).toBeNull();
  expect(open).not.toHaveBeenCalled();
});

it("says that a part the page needs is late, after its quick tries", async () => {
  const { part } = aPart();
  tellIfLate(part);
  void part();
  await pass(30_000);
  expect(failedPart.current()).toBeNull();
  await pass(1000);
  expect(failedPart.current()).toMatchObject({ text: "late" });
  network.down = false;
  await pass(60_000);
  expect(failedPart.current()).toBeNull();
});
