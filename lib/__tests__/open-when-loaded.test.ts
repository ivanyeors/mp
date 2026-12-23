// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { persistently } from "../persistent-load";
import { failedPart, openWhenLoaded } from "../open-when-loaded";

const network = { down: true, onLine: true };
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const press = (event: string) => window.dispatchEvent(new Event(event));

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

it.each(["pointerdown", "keydown"])("stays closed when a %s came after the request", async (action) => {
  const { part, open, ask } = aPart();
  ask();
  await pass();
  press(action);
  network.down = false;
  await pass(60_000);
  expect(part.value).toBe("part");
  expect(open).not.toHaveBeenCalled();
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
  expect(failedPart.pathname()).toBe("/en-sg/faq");
  network.down = false;
  await pass(1000);
  expect(failedPart.pathname()).toBeNull();
});

it("says nothing while the browser is offline, and opens on reconnecting", async () => {
  network.onLine = false;
  const { open, ask } = aPart();
  ask();
  await pass();
  expect(failedPart.pathname()).toBeNull();
  Object.assign(network, { down: false, onLine: true });
  press("online");
  await pass();
  expect(open).toHaveBeenCalledOnce();
});

it("says nothing about a part that only failed in the background", async () => {
  const { part } = aPart();
  void part();
  await pass(60_000);
  expect(failedPart.pathname()).toBeNull();
});
