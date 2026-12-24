// @vitest-environment jsdom
import { Suspense, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FIRST_WAIT_MS, LONGEST_WAIT_MS, TRY_LIMIT_MS, lateParts, type Stuck } from "@/lib/late-parts";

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
    const parts = lateParts(load, { pressFailed: failed });
    await mount(parts);
    parts.loadOrTell();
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

  it("tells once of a press whose try has already failed when its step is asked for", async () => {
    vi.useFakeTimers();
    const pressFailed = vi.fn();
    const parts = lateParts(async (): Promise<typeof partsModule> => {
      throw new Error("the network is down");
    }, { pressFailed });
    await mount(parts);
    void parts.preloadQuietly();
    await vi.runAllTimersAsync();
    parts.loadOrTell();
    await vi.advanceTimersByTimeAsync(300);
    expect(pressFailed).toHaveBeenCalledTimes(1);
    await act(async () => goTo("preview"));
    await act(async () => vi.runAllTimersAsync());
    expect(pressFailed).toHaveBeenCalledTimes(1);
    expect(host.textContent).toBe("Photos");
  });

  describe("on a page that opens on them", () => {
    const visible = vi.spyOn(document, "visibilityState", "get");
    const online = vi.spyOn(navigator, "onLine", "get");
    let up = false;
    let stuck: Stuck[] = [];
    const load = vi.fn(async () => {
      if (!up) throw new Error("the network is down");
      return partsModule;
    });
    const openOnReview = async () => {
      vi.useFakeTimers();
      up = false;
      stuck = [];
      load.mockClear();
      const parts = lateParts(load, { pageStuck: (told) => stuck.push(told) });
      const Page = () => {
        parts.useParts();
        return <p>Open</p>;
      };
      host = document.createElement("div");
      root = createRoot(host);
      await act(async () =>
        root!.render(
          <Suspense fallback={<p>Not yet</p>}>
            <Page />
          </Suspense>,
        ),
      );
      await act(async () => vi.advanceTimersByTimeAsync(2_000));
    };
    beforeEach(() => {
      visible.mockReturnValue("visible");
      online.mockReturnValue(true);
    });

    it("says it is stuck once, and waits longer between tries up to a ceiling", async () => {
      await openOnReview();
      expect(load).toHaveBeenCalledTimes(3);
      expect(stuck).toHaveLength(1);
      expect(host.textContent).toContain("Not yet");
      const triedAt: number[] = [];
      let seen = load.mock.calls.length;
      for (let second = 1; second <= 300; second += 1) {
        await act(async () => vi.advanceTimersByTimeAsync(1_000));
        if (load.mock.calls.length > seen) triedAt.push(second);
        expect(load.mock.calls.length - seen).toBeLessThanOrEqual(1);
        seen = load.mock.calls.length;
      }
      const waits = triedAt.map((at, i) => (at - (triedAt[i - 1] ?? 0)) * 1_000).slice(1);
      expect(waits).toEqual([FIRST_WAIT_MS * 2, FIRST_WAIT_MS * 4, FIRST_WAIT_MS * 8, LONGEST_WAIT_MS, LONGEST_WAIT_MS, LONGEST_WAIT_MS]);
      expect(stuck).toHaveLength(1);
      up = true;
      await act(async () => vi.advanceTimersByTimeAsync(LONGEST_WAIT_MS));
      expect(host.textContent).toBe("Open");
      expect(vi.getTimerCount()).toBe(0);
    });

    it("tries nothing while offline, and once at once when the line is back", async () => {
      online.mockReturnValue(false);
      await openOnReview();
      expect(load).toHaveBeenCalledTimes(1);
      expect(stuck).toHaveLength(1);
      await act(async () => vi.advanceTimersByTimeAsync(300_000));
      expect(load).toHaveBeenCalledTimes(1);
      up = true;
      online.mockReturnValue(true);
      await act(async () => {
        window.dispatchEvent(new Event("online"));
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(load).toHaveBeenCalledTimes(2);
      expect(host.textContent).toBe("Open");
    });

    it("tries nothing while the tab is hidden, and goes on once it is shown", async () => {
      await openOnReview();
      visible.mockReturnValue("hidden");
      await act(async () => vi.advanceTimersByTimeAsync(300_000));
      expect(load).toHaveBeenCalledTimes(3);
      up = true;
      visible.mockReturnValue("visible");
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(host.textContent).toBe("Open");
    });

    it("lets the visitor try again: says so again if that fails, opens if it does not", async () => {
      await openOnReview();
      await act(async () => {
        stuck.at(-1)!.tryAgain();
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(load).toHaveBeenCalledTimes(4);
      expect(stuck).toHaveLength(2);
      up = true;
      await act(async () => {
        stuck.at(-1)!.tryAgain();
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(host.textContent).toBe("Open");
      expect(stuck).toHaveLength(2);
    });
  });

  it("opens a page that has state on both sides of it, however soon the parts land", async () => {
    const { useState } = await import("react");
    const errors: unknown[] = [];
    for (const delay of [0, 1, 5]) {
      const parts = lateParts(async () => {
        for (let turn = 0; turn < delay; turn += 1) await null;
        return partsModule;
      });
      const Page = () => {
        const [before] = useState("Open");
        parts.useParts();
        const [after] = useState("now");
        return <p>{`${before} ${after}`}</p>;
      };
      const page = document.createElement("div");
      page.innerHTML = "<!--$--><p>Open now</p><!--/$-->";
      const { hydrateRoot } = await import("react-dom/client");
      const hydrated = await act(async () => hydrateRoot(page, <Suspense fallback={null}><Page /></Suspense>, { onRecoverableError: (e) => errors.push(e), onUncaughtError: (e) => errors.push(e) }));
      await act(async () => parts.preload());
      expect(page.textContent).toBe("Open now");
      await act(async () => hydrated.unmount());
    }
    expect(errors).toEqual([]);
  });

  it("counts a download that hangs as failed, and still takes it when it lands", async () => {
    vi.useFakeTimers();
    const { load, give } = held();
    const parts = lateParts(load);
    const goOn = vi.fn();
    parts.afterFirstTry(goOn);
    await vi.advanceTimersByTimeAsync(TRY_LIMIT_MS - 1);
    expect(goOn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(goOn).toHaveBeenCalledTimes(1);
    expect(parts.isLoaded()).toBe(false);
    give();
    await vi.advanceTimersByTimeAsync(0);
    expect(parts.isLoaded()).toBe(true);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(load).toHaveBeenCalledTimes(1);
    expect(goOn).toHaveBeenCalledTimes(1);
  });

  it("tells of each failed attempt once, and after a first failure answers the next press at once", async () => {
    vi.useFakeTimers();
    let up = false;
    const load = vi.fn(async () => {
      if (!up) throw new Error("the network is down");
      return partsModule;
    });
    const onFailure = vi.fn();
    const parts = lateParts(load, { pressFailed: onFailure });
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
