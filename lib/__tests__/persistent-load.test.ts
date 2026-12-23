// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { persistently } from "../persistent-load";

const browser = { hidden: false, onLine: true };

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(browser, { hidden: false, onLine: true });
  vi.spyOn(document, "hidden", "get").mockImplementation(() => browser.hidden);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => browser.onLine);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const failing = (times: number) => {
  let left = times;
  return vi.fn(async () => {
    if (left-- > 0) throw new Error("ChunkLoadError");
    return "part";
  });
};
const GONE = Number.POSITIVE_INFINITY;
const HOUR = 3_600_000;
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const fire = async (target: EventTarget, event: string) => {
  target.dispatchEvent(new Event(event));
  await pass();
};

describe("persistently, in the background", () => {
  it("downloads once however often it is asked", async () => {
    const load = failing(0);
    const part = persistently(load);
    expect(part.value).toBeUndefined();
    expect(await Promise.all([part(), part(), part.now()])).toEqual(["part", "part", "part"]);
    expect(load).toHaveBeenCalledOnce();
    expect(part.value).toBe("part");
  });

  it("never rejects: the first asker gets the part when a later try works", async () => {
    const load = failing(3);
    const done = vi.fn();
    void persistently(load)().then(done);
    await pass(1000 + 2000);
    expect(load).toHaveBeenCalledTimes(3);
    expect(done).not.toHaveBeenCalled();
    await pass(4000);
    expect(done).toHaveBeenCalledWith("part");
  });

  it("stops after five retries when the file is gone for good", async () => {
    const load = failing(GONE);
    void persistently(load)();
    await pass(HOUR);
    for (let i = 0; i < 20; i++) {
      for (const event of ["focus", "pointerdown", "keydown"]) await fire(window, event);
      await fire(document, "visibilitychange");
    }
    expect(load).toHaveBeenCalledTimes(1 + 5);
  });

  it("tries once more each time the browser comes back online after that", async () => {
    const load = failing(6);
    const done = vi.fn();
    void persistently(load)().then(done);
    await pass(HOUR);
    await fire(window, "online");
    expect(done).toHaveBeenCalledWith("part");
  });

  it("does not try while the tab is hidden, and does when it is shown", async () => {
    const load = failing(1);
    void persistently(load)();
    await pass();
    browser.hidden = true;
    await pass(HOUR);
    await fire(window, "online");
    expect(load).toHaveBeenCalledTimes(1);
    browser.hidden = false;
    await fire(document, "visibilitychange");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not use up its retries while offline", async () => {
    const load = failing(1);
    void persistently(load)();
    await pass();
    browser.onLine = false;
    await pass(HOUR);
    expect(load).toHaveBeenCalledTimes(1);
    browser.onLine = true;
    await fire(window, "online");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not ask again because the visitor types or taps", async () => {
    const load = failing(GONE);
    void persistently(load)();
    await pass();
    await fire(window, "keydown");
    await fire(window, "pointerdown");
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("persistently, asked for directly", () => {
  it("fails when that try fails, and may always try again", async () => {
    const load = failing(7);
    const part = persistently(load);
    void part();
    await pass(HOUR);
    await expect(part.now()).rejects.toThrow("ChunkLoadError");
    await expect(part.now()).resolves.toBe("part");
    await expect(part()).resolves.toBe("part");
  });

  it("does not start a second download beside one that is running", async () => {
    const load = vi.fn(() => new Promise<string>(() => undefined));
    const part = persistently(load);
    void part();
    void part.now();
    void part.now();
    expect(load).toHaveBeenCalledOnce();
  });
});
