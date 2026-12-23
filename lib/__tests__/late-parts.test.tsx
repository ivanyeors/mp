// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { lateParts } from "@/lib/late-parts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Step = "photos" | "preview";
const partsModule = { Review: ({ name }: { name: string }) => <p>Review for {name}</p>, twice: (n: number) => n * 2 };

function held() {
  let give!: () => void;
  const load = vi.fn(() => new Promise<typeof partsModule>((resolve) => (give = () => resolve(partsModule))));
  return { load, give: () => give() };
}

let root: Root | null = null;
let host: HTMLElement;
let goTo: (step: Step) => void;

async function mount(parts: ReturnType<typeof lateParts<typeof partsModule>>, first: Step = "photos") {
  const { useState } = await import("react");
  const Review = parts.part("Review");
  function Page() {
    const [asked, setAsked] = useState<Step>(first);
    goTo = setAsked;
    const step = parts.useShownStep(asked, (s) => s === "preview");
    return step === "preview" ? <Review name="Ann" /> : <p>Photos</p>;
  }
  host = document.createElement("div");
  root = createRoot(host);
  await act(async () => root!.render(<Page />));
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.useRealTimers();
});

describe("lateParts", () => {
  it("downloads nothing until a step asks for it", async () => {
    const { load } = held();
    await mount(lateParts(load));
    expect(load).not.toHaveBeenCalled();
  });

  it("keeps the step on screen until the next step's parts are here, never a blank page", async () => {
    const { load, give } = held();
    await mount(lateParts(load));
    await act(async () => goTo("preview"));
    expect(load).toHaveBeenCalledTimes(1);
    expect(host.textContent).toBe("Photos");
    await act(async () => give());
    expect(host.textContent).toBe("Review for Ann");
  });

  it("changes step in the same pass once warmed", async () => {
    const parts = lateParts(async () => partsModule);
    await mount(parts);
    await parts.preload();
    act(() => goTo("preview"));
    expect(host.textContent).toBe("Review for Ann");
  });

  it("goes back at once while the parts are still on their way", async () => {
    const { load } = held();
    await mount(lateParts(load));
    await act(async () => goTo("preview"));
    await act(async () => goTo("photos"));
    expect(host.textContent).toBe("Photos");
  });

  it("tries a failed download again, then says so and lets the next press retry", async () => {
    vi.useFakeTimers();
    const failed = vi.fn();
    let up = false;
    const load = vi.fn(async () => {
      if (!up) throw new Error("offline");
      return partsModule;
    });
    const parts = lateParts(load, failed);
    await mount(parts);
    await act(async () => goTo("preview"));
    await act(async () => vi.runAllTimersAsync());
    expect(load).toHaveBeenCalledTimes(3);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(host.textContent).toBe("Photos");
    up = true;
    await act(async () => {
      parts.warm();
      await vi.runAllTimersAsync();
    });
    expect(host.textContent).toBe("Review for Ann");
  });

  it("settles work that waited for the parts when they cannot load, once, and in place of the notice", async () => {
    vi.useFakeTimers();
    const onFailure = vi.fn();
    const parts = lateParts(async (): Promise<typeof partsModule> => {
      throw new Error("the network is down");
    }, onFailure);
    const work = vi.fn();
    const otherwise = vi.fn();
    parts.whenLoaded(work, otherwise);
    await vi.runAllTimersAsync();
    expect(otherwise).toHaveBeenCalledTimes(1);
    expect(work).not.toHaveBeenCalled();
    expect(onFailure).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("tells of each failed attempt once, and after a first failure answers the next press at once", async () => {
    vi.useFakeTimers();
    let up = false;
    const load = vi.fn(async () => {
      if (!up) throw new Error("the network is down");
      return partsModule;
    });
    const onFailure = vi.fn();
    const parts = lateParts(load, onFailure);
    parts.loadOrTell();
    parts.loadOrTell();
    await vi.runAllTimersAsync();
    expect(load).toHaveBeenCalledTimes(3);
    expect(onFailure).toHaveBeenCalledTimes(1);
    parts.loadOrTell();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(4);
    expect(onFailure).toHaveBeenCalledTimes(2);
    up = true;
    parts.loadOrTell();
    await vi.runAllTimersAsync();
    expect(parts.isLoaded()).toBe(true);
    expect(onFailure).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("starts warming only once the step that was clicked has settled, and once", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => partsModule);
    const parts = lateParts(load);
    parts.warm();
    parts.warm();
    expect(load).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    parts.warm();
    await vi.runAllTimersAsync();
    expect(load).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("runs work that needs the parts after they load, and refuses a call before that", async () => {
    const { load, give } = held();
    const parts = lateParts(load);
    const twice = parts.call("twice");
    expect(() => twice(2)).toThrow(/before its part of the page loaded/);
    const work = vi.fn();
    parts.whenLoaded(work);
    expect(work).not.toHaveBeenCalled();
    give();
    await parts.preload();
    expect(work).toHaveBeenCalledTimes(1);
    expect(twice(2)).toBe(4);
    parts.whenLoaded(work);
    expect(work).toHaveBeenCalledTimes(2);
  });
});
