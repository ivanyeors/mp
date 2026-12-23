// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { persistently } from "../persistent-load";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const failing = (times: number) => {
  let left = times;
  return vi.fn(async () => {
    if (left-- > 0) throw new Error("ChunkLoadError");
    return "part";
  });
};
const flush = () => vi.advanceTimersByTimeAsync(0);

describe("persistently", () => {
  it("downloads once however often it is asked", async () => {
    const load = failing(0);
    const part = persistently(load);
    expect(part.value).toBeUndefined();
    expect(await Promise.all([part(), part()])).toEqual(["part", "part"]);
    expect(load).toHaveBeenCalledOnce();
    expect(part.value).toBe("part");
  });

  it("never rejects: the first asker gets the part when a later try works", async () => {
    const load = failing(3);
    const done = vi.fn();
    void persistently(load)().then(done);
    await vi.advanceTimersByTimeAsync(1000 + 2000);
    expect(load).toHaveBeenCalledTimes(3);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(4000);
    expect(done).toHaveBeenCalledWith("part");
  });

  it("tries again at once when the part is needed again", async () => {
    const load = failing(1);
    const part = persistently(load);
    void part();
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    const second = part();
    await flush();
    expect(await second).toBe("part");
  });

  it.each(["online", "focus", "pointerdown", "keydown"])("tries again at once on %s", async (event) => {
    const load = failing(1);
    void persistently(load)();
    await flush();
    window.dispatchEvent(new Event(event));
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("waits at most 30 seconds between tries", async () => {
    const load = failing(1000);
    void persistently(load)();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    const before = load.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(load.mock.calls.length).toBe(before + 1);
  });
});
