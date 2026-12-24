// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "connection");
});

const load = () => vi.fn(() => Promise.resolve());

describe("warmUp", () => {
  it("waits for the page to go quiet, then loads one after another", async () => {
    const { warmUp } = await import("../warm-up");
    const [first, second] = [load(), load()];
    warmUp(first);
    warmUp(second);
    await vi.advanceTimersByTimeAsync(1500);
    expect(first).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3000);
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
  });

  it("starts at the first touch, and carries on past a failed load", async () => {
    const { warmUp } = await import("../warm-up");
    const failing = vi.fn(() => Promise.reject(new Error("offline")));
    const next = load();
    warmUp(failing);
    warmUp(next);
    window.dispatchEvent(new Event("pointerdown"));
    await vi.advanceTimersByTimeAsync(1200);
    expect(failing).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledOnce();
  });

  it("downloads nothing unasked for a visitor saving data", async () => {
    Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
    const { warmUp } = await import("../warm-up");
    const only = load();
    warmUp(only);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(only).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("scroll"));
    await vi.advanceTimersByTimeAsync(1200);
    expect(only).toHaveBeenCalledOnce();
  });

  it("does not let one download that hangs hold up the rest", async () => {
    const { warmUp } = await import("../warm-up");
    const next = load();
    warmUp(() => new Promise(() => undefined));
    warmUp(next);
    window.dispatchEvent(new Event("pointerdown"));
    await vi.advanceTimersByTimeAsync(7000);
    expect(next).toHaveBeenCalledOnce();
  });
});
