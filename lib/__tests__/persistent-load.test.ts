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

  it("goes on once a minute after five quick retries", async () => {
    const load = failing(GONE);
    void persistently(load)();
    await pass(1000 + 2000 + 4000 + 8000 + 16_000);
    expect(load).toHaveBeenCalledTimes(1 + 5);
    await pass(59_999);
    expect(load).toHaveBeenCalledTimes(1 + 5);
    await pass(1);
    expect(load).toHaveBeenCalledTimes(1 + 5 + 1);
    await pass(10 * 60_000);
    expect(load).toHaveBeenCalledTimes(1 + 5 + 1 + 10);
  });

  it("tries at once when the browser comes back online", async () => {
    const load = failing(6);
    const done = vi.fn();
    void persistently(load)().then(done);
    await pass(31_000);
    expect(load).toHaveBeenCalledTimes(6);
    await fire(window, "online");
    expect(done).toHaveBeenCalledWith("part");
  });

  it.each(["focus", "pointerdown", "keydown"])("a burst of %s is one try, and none right after another", async (event) => {
    const load = failing(GONE);
    void persistently(load)();
    await pass(31_000);
    for (let i = 0; i < 20; i++) await fire(window, event);
    expect(load).toHaveBeenCalledTimes(6);
    await pass(20_000);
    for (let i = 0; i < 20; i++) await fire(window, event);
    expect(load).toHaveBeenCalledTimes(7);
  });

  it("asks a handful of times a minute at most, however much the visitor presses", async () => {
    const load = failing(GONE);
    void persistently(load)();
    await pass(31_000);
    load.mockClear();
    for (let second = 0; second < 60; second++) {
      for (const event of ["focus", "pointerdown", "keydown"]) await fire(window, event);
      await pass(1000);
    }
    expect(load.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it("asks no more often after the tab was hidden and shown", async () => {
    const load = failing(GONE);
    void persistently(load)();
    await pass(31_000);
    browser.hidden = true;
    await pass(HOUR);
    browser.hidden = false;
    await fire(document, "visibilitychange");
    load.mockClear();
    for (let i = 0; i < 40; i++) await fire(window, "keydown");
    expect(load).not.toHaveBeenCalled();
    await pass(20_000);
    for (let i = 0; i < 40; i++) await fire(window, "keydown");
    expect(load).toHaveBeenCalledOnce();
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
});

describe("persistently, asked for directly", () => {
  it("fails when that try fails, and may always try again", async () => {
    const load = failing(7);
    const part = persistently(load);
    void part();
    await pass(31_000);
    await expect(part.now()).rejects.toThrow("ChunkLoadError");
    await expect(part.now()).resolves.toBe("part");
    await expect(part()).resolves.toBe("part");
  });

  it("does not put off the next automatic try, however many presses fail", async () => {
    const load = failing(GONE);
    const part = persistently(load);
    for (let i = 0; i < 8; i++) await part.now().catch(() => undefined);
    load.mockClear();
    await pass(30_000);
    expect(load.mock.calls.length).toBeGreaterThanOrEqual(1);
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

describe("the sign-in code, which a signed-in page asks for by itself", () => {
  it("is asked for once, not on every key, after the tab was hidden and shown", async () => {
    const asked = vi.fn();
    vi.resetModules();
    vi.doMock("../persistent-load", async (original) => {
      const actual = await original<typeof import("../persistent-load")>();
      return {
        persistently: () =>
          actual.persistently(async () => {
            asked();
            throw new Error("ChunkLoadError");
          }),
      };
    });
    document.cookie = "sb-test-auth-token=x";
    await import("../supabase/session-watch");
    await pass(31_000);
    browser.hidden = true;
    await pass(HOUR);
    browser.hidden = false;
    await fire(document, "visibilitychange");
    asked.mockClear();
    for (let i = 0; i < 40; i++) await fire(window, "keydown");
    document.cookie = "sb-test-auth-token=; Max-Age=0";
    vi.doUnmock("../persistent-load");
    expect(asked).not.toHaveBeenCalled();
  });
});
