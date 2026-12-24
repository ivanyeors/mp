// @vitest-environment jsdom
import { StrictMode, Suspense, act } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useOncePerKey } from "@/hooks/use-once-per-key";
import { FIRST_WAIT_MS, LONGEST_WAIT_MS, SETTLE_WITHIN_MS, TELL_MS, lateParts, type Stuck } from "@/lib/late-parts";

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
let swapPage: () => Promise<void>;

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
  await act(async () => root!.render(<Page key="first" />));
  swapPage = () => act(async () => root!.render(<Page key="second" />));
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
    const parts = lateParts(load);
    await mount(parts);
    await act(async () => {
      parts.loadOrTell();
      goTo("preview");
    });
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
    const parts = lateParts(load);
    await mount(parts);
    await act(async () => {
      parts.loadOrTell();
      goTo("preview");
    });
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
    let open = false;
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
      open = false;
      host = document.createElement("div");
      host.innerHTML = "<!--$--><p>Open</p><!--/$-->";
      root = await act(async () =>
        hydrateRoot(
          host,
          <Suspense fallback={null}>
            <parts.Opens when waiting={<p>Waiting</p>}>
              <p ref={() => void (open = true)}>Open</p>
            </parts.Opens>
          </Suspense>,
        ),
      );
      await act(async () => vi.advanceTimersByTimeAsync(2_000));
    };
    const Page = ({ parts }: { parts: ReturnType<typeof lateParts<typeof partsModule>> }) => (
      <parts.Opens when waiting={<Wait parts={parts} />}>
        <p>Open</p>
      </parts.Opens>
    );
    const Wait = ({ parts }: { parts: ReturnType<typeof lateParts<typeof partsModule>> }) => (
      <button onClick={parts.tellWhenStuck}>{parts.usePhase()}</button>
    );
    const comeByLink = async (parts: ReturnType<typeof lateParts<typeof partsModule>>) => {
      const { startTransition } = await import("react");
      host = document.createElement("div");
      root = createRoot(host);
      await act(async () => root!.render(<Suspense><p>The page before</p></Suspense>));
      await act(async () => startTransition(() => root!.render(<Suspense><Page parts={parts} /></Suspense>)));
    };
    beforeEach(() => {
      visible.mockReturnValue("visible");
      online.mockReturnValue(true);
    });

    it("says it is stuck once, and waits longer between tries up to a ceiling", async () => {
      await openOnReview();
      expect(load).toHaveBeenCalledTimes(3);
      expect(stuck).toHaveLength(1);
      expect(open).toBe(false);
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
      expect(open).toBe(true);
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
      expect(open).toBe(true);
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
      expect(open).toBe(true);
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
      expect(open).toBe(true);
      expect(stuck).toHaveLength(2);
    });

    it("keeps the page before while it tries, then says it is stuck on the page asked for, and opens when the line is back", async () => {
      vi.useFakeTimers();
      up = false;
      load.mockClear();
      const pageStuck = vi.fn();
      const parts = lateParts(load, { pageStuck });
      await comeByLink(parts);
      expect(host.textContent).toBe("The page before");
      await act(async () => vi.advanceTimersByTimeAsync(2_000));
      expect(host.textContent).toBe("stuck");
      expect(pageStuck).not.toHaveBeenCalled();
      const before = load.mock.calls.length;
      await act(async () => {
        host.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      expect(load).toHaveBeenCalledTimes(before + 1);
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(host.textContent).toBe("stuck");
      up = true;
      await act(async () => vi.advanceTimersByTimeAsync(LONGEST_WAIT_MS));
      expect(host.textContent).toBe("Open");
      expect(vi.getTimerCount()).toBe(0);
    });

    it("shows that it is trying again until that try has ended", async () => {
      vi.useFakeTimers();
      up = false;
      load.mockClear();
      const parts = lateParts(load);
      await comeByLink(parts);
      await act(async () => vi.advanceTimersByTimeAsync(2_000));
      const slow = held();
      load.mockImplementationOnce(slow.load);
      await act(async () => parts.tellWhenStuck());
      expect(host.textContent).toBe("trying");
      await act(async () => vi.advanceTimersByTimeAsync(TELL_MS));
      expect(host.textContent).toBe("stuck");
      await act(async () => slow.give());
      expect(host.textContent).toBe("Open");
    });

    it.each([["while it still waits on the page before", 0], ["once it has said so", 2_000]])("stops trying when the visitor goes elsewhere %s, and starts anew when they return", async (_, after) => {
      vi.useFakeTimers();
      up = false;
      load.mockClear();
      const parts = lateParts(load);
      await comeByLink(parts);
      await act(async () => vi.advanceTimersByTimeAsync(after));
      await act(async () => root!.render(<p>Elsewhere</p>));
      await act(async () => vi.advanceTimersByTimeAsync(10_000));
      const tried = load.mock.calls.length;
      await act(async () => vi.advanceTimersByTimeAsync(600_000));
      expect(load).toHaveBeenCalledTimes(tried);
      expect(tried).toBeLessThanOrEqual(3);
      expect(vi.getTimerCount()).toBe(0);
      expect(host.textContent).toBe("Elsewhere");
      await act(async () => root!.unmount());
      await comeByLink(parts);
      expect(load).toHaveBeenCalledTimes(tried + 1);
      expect(host.textContent).toBe("stuck");
      up = true;
      await act(async () => vi.advanceTimersByTimeAsync(LONGEST_WAIT_MS));
      expect(host.textContent).toBe("Open");
    });

    const seconds = (n: number) => act(async () => vi.advanceTimersByTimeAsync(n * 1_000));

    it("offers Try again once, 15 s from the press, to a visitor who opens the page again while an earlier loop sleeps and downloads hang", async () => {
      vi.useFakeTimers();
      const hang = vi.fn(() => new Promise<typeof partsModule>(() => undefined));
      const parts = lateParts(hang);
      await comeByLink(parts);
      for (let second = 1; second <= 36; second += 1) await seconds(1);
      expect(host.textContent).toBe("stuck");
      await act(async () => root!.unmount());
      await seconds(4);
      await comeByLink(parts);
      const shown: string[] = [];
      for (let second = 1; second <= 90; second += 1) {
        await seconds(1);
        if (shown.at(-1) !== host.textContent) shown.push(host.textContent!);
        expect(host.textContent).toBe(second < 15 ? "The page before" : "stuck");
      }
      expect(shown).toEqual(["The page before", "stuck"]);
      hang.mockImplementation(async () => partsModule);
      await seconds(LONGEST_WAIT_MS / 1_000 + 15);
      expect(host.textContent).toBe("Open");
    });

    it("offers Try again when the earlier loop wakes between the message and the page coming on screen", async () => {
      vi.useFakeTimers();
      const parts = lateParts(vi.fn(() => new Promise<typeof partsModule>(() => undefined)));
      await comeByLink(parts);
      for (let second = 1; second <= 29; second += 1) await seconds(1);
      await act(async () => root!.unmount());
      await seconds(0.9);
      await comeByLink(parts);
      await seconds(14.9);
      expect(host.textContent).toBe("The page before");
      await seconds(0.3);
      expect(host.textContent).toBe("stuck");
      await seconds(2);
      expect(host.textContent).toBe("stuck");
    });

    it("stays stuck through a new render under StrictMode, which takes its listeners away and puts them back", async () => {
      vi.useFakeTimers();
      up = false;
      const parts = lateParts(load);
      host = document.createElement("div");
      root = createRoot(host);
      const render = () => act(async () => root!.render(<StrictMode><Suspense fallback="Suspended"><Page parts={parts} /></Suspense></StrictMode>));
      await render();
      await seconds(2);
      expect(host.textContent).toBe("stuck");
      load.mockImplementation(() => new Promise(() => undefined));
      await render();
      expect(host.textContent).toBe("stuck");
      load.mockImplementation(async () => {
        if (!up) throw new Error("the network is down");
        return partsModule;
      });
      up = true;
      await seconds(60);
      expect(host.textContent).toBe("Open");
    });

    it("says nothing of a return whose download takes 12 s, and tells at 15 s of one that then lands", async () => {
      for (const [lands, said] of [[12_000, 0], [17_000, 1]] as const) {
        vi.useFakeTimers();
        const slow = held();
        const pageStuck = vi.fn();
        const parts = lateParts(slow.load, { pageStuck });
        const page = document.createElement("div");
        page.innerHTML = "<!--$--><p>Open</p><!--/$-->";
        let on = false;
        const here = await act(async () =>
          hydrateRoot(page, <Suspense fallback={null}><parts.Opens when waiting={null}><p ref={() => void (on = true)}>Open</p></parts.Opens></Suspense>),
        );
        await act(async () => vi.advanceTimersByTimeAsync(Math.min(lands, TELL_MS - 1)));
        expect(pageStuck).not.toHaveBeenCalled();
        await act(async () => vi.advanceTimersByTimeAsync(Math.max(0, lands - TELL_MS + 1)));
        expect(pageStuck).toHaveBeenCalledTimes(said);
        await act(async () => slow.give());
        expect(on).toBe(true);
        await act(async () => here.unmount());
      }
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
        const [after] = useState("now");
        return <parts.Opens when waiting={null}><p>{`${before} ${after}`}</p></parts.Opens>;
      };
      const page = document.createElement("div");
      page.innerHTML = "<!--$--><p>Open now</p><!--/$-->";
      const hydrated = await act(async () => hydrateRoot(page, <Suspense fallback={null}><Page /></Suspense>, { onRecoverableError: (e) => errors.push(e), onUncaughtError: (e) => errors.push(e) }));
      await act(async () => parts.preload());
      expect(page.textContent).toBe("Open now");
      await act(async () => hydrated.unmount());
    }
    expect(errors).toEqual([]);
  });

  it("lets the session check settle at 10 s on a download that hangs, and still takes it when it lands", async () => {
    vi.useFakeTimers();
    const { load, give } = held();
    const parts = lateParts(load);
    const goOn = vi.fn();
    parts.afterFirstTry(goOn);
    await vi.advanceTimersByTimeAsync(SETTLE_WITHIN_MS - 1);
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

  it("lets the session check settle at the first try that fails, not after the whole cycle", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async (): Promise<typeof partsModule> => {
      throw new Error("the network is down");
    });
    const goOn = vi.fn();
    lateParts(load).afterFirstTry(goOn);
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    expect(goOn).toHaveBeenCalledTimes(1);
  });

  describe("a press whose download is slow", () => {
    const pressed = async () => {
      vi.useFakeTimers();
      const slow = held();
      const pressFailed = vi.fn();
      const parts = lateParts(slow.load, { pressFailed });
      await mount(parts);
      const press = () => {
        window.dispatchEvent(new Event("pointerdown"));
        parts.loadOrTell();
        goTo("preview");
      };
      await act(async () => press());
      return { ...slow, parts, press, pressFailed };
    };
    const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

    it.each([[49, "Review for Ann"], [50, "Photos"]])("after the message, %i px of scroll leaves the visitor on: %s", async (px, shown) => {
      const { give } = await pressed();
      vi.stubGlobal("scrollY", 300);
      await wait(TELL_MS);
      vi.stubGlobal("scrollY", 300 + px);
      window.dispatchEvent(new Event("scroll"));
      await act(async () => give());
      expect(host.textContent).toBe(shown);
      vi.unstubAllGlobals();
    });

    const watching = () => {
      const on = new Set<string>();
      vi.spyOn(window, "addEventListener").mockImplementation((name) => void on.add(name));
      vi.spyOn(window, "removeEventListener").mockImplementation((name) => void on.delete(name));
      return on;
    };

    it.each([["before the message", TELL_MS - 1], ["after it", TELL_MS]])("says nothing more and leaves no listener once the page is left %s", async (_, after) => {
      const { pressFailed } = await pressed();
      const on = watching();
      await wait(after);
      expect([...on].sort()).toEqual(after === TELL_MS ? ["input", "keydown", "pointerdown", "scroll", "wheel"] : []);
      await act(async () => root!.unmount());
      root = null;
      await wait(60_000);
      expect(pressFailed).toHaveBeenCalledTimes(after === TELL_MS ? 1 : 0);
      expect([...on]).toEqual([]);
      vi.restoreAllMocks();
    });

    const leaving = {
      "for another page and back": async (parts: Parameters<typeof mount>[0]) => {
        await act(async () => root!.unmount());
        await mount(parts);
      },
      "for a page with a walk of its own": () => swapPage(),
    };

    it.each(Object.entries(leaving))("shows a step that is asked for without a press, after a visitor who had gone on left %s", async (_, leave) => {
      const { give, parts } = await pressed();
      await wait(TELL_MS);
      window.dispatchEvent(new Event("pointerdown"));
      await act(async () => give());
      expect(host.textContent).toBe("Photos");
      await leave(parts);
      await act(async () => goTo("preview"));
      expect(host.textContent).toBe("Review for Ann");
    });

    it.each(Object.entries(leaving))("tells the next page nothing of a press left behind %s", async (_, leave) => {
      const { parts, pressFailed } = await pressed();
      await wait(5_000);
      await leave(parts);
      await wait(TELL_MS);
      expect(pressFailed).not.toHaveBeenCalled();
    });

    it.each(["alone", "right after a page whose own press was still under way"])("tells of a press a page makes as it opens under StrictMode, %s", async (how) => {
      vi.useFakeTimers();
      const { useState } = await import("react");
      const pressFailed = vi.fn();
      const parts = lateParts(held().load, { pressFailed });
      let handedOver = false;
      const Page = () => {
        const [asked, setAsked] = useState<Step>("photos");
        const step = parts.useShownStep(asked, (s) => s === "preview");
        useOncePerKey("opened", () => {
          if (!handedOver) return;
          handedOver = false;
          parts.loadOrTell();
          setAsked("preview");
        });
        return <p>{step}</p>;
      };
      root = createRoot(document.createElement("div"));
      const show = (key: string) => act(async () => root!.render(<StrictMode><Page key={key} /></StrictMode>));
      if (how !== "alone") {
        await show("first");
        parts.loadOrTell();
        await wait(10_000);
      }
      handedOver = true;
      await show("second");
      await wait(TELL_MS - 1000);
      expect(pressFailed).not.toHaveBeenCalled();
      await wait(1000);
      expect(pressFailed).toHaveBeenCalledTimes(1);
    });

    it("tells nothing of a press left behind on a page that has no walk", async () => {
      vi.useFakeTimers();
      const pressFailed = vi.fn();
      const parts = lateParts(held().load, { pressFailed });
      const Link = () => <p>{String(parts.useLoaded())}</p>;
      const show = async () => {
        root = createRoot(document.createElement("div"));
        await act(async () => root!.render(<Link />));
      };
      await show();
      parts.whenLoaded(() => undefined);
      await wait(5_000);
      await act(async () => root!.unmount());
      await show();
      await wait(TELL_MS);
      expect(pressFailed).not.toHaveBeenCalled();
    });

    it("lets the next step come up once a press that was gone on from is forgotten", async () => {
      const { give, parts } = await pressed();
      await wait(TELL_MS);
      window.dispatchEvent(new Event("pointerdown"));
      await act(async () => goTo("photos"));
      parts.forgetPress();
      await act(async () => give());
      await act(async () => goTo("preview"));
      expect(host.textContent).toBe("Review for Ann");
    });

    it("says nothing of a press the visitor has taken back, and tells of the next one", async () => {
      const { parts, press, pressFailed } = await pressed();
      await wait(5_000);
      parts.forgetPress();
      await act(async () => goTo("photos"));
      await wait(1_000);
      await act(async () => press());
      await wait(TELL_MS - 1);
      expect(pressFailed).not.toHaveBeenCalled();
      await wait(1);
      expect(pressFailed).toHaveBeenCalledTimes(1);
    });

    it("says nothing when it lands after 12 s, and goes on", async () => {
      const { give, pressFailed } = await pressed();
      await wait(12_000);
      expect(pressFailed).not.toHaveBeenCalled();
      await act(async () => give());
      expect(host.textContent).toBe("Review for Ann");
      await wait(60_000);
      expect(pressFailed).not.toHaveBeenCalled();
    });

    it("says so at 15 s, and still goes on when it lands for a visitor who has done nothing since", async () => {
      const { give, pressFailed } = await pressed();
      await wait(TELL_MS - 1);
      expect(pressFailed).not.toHaveBeenCalled();
      await wait(1);
      expect(pressFailed).toHaveBeenCalledTimes(1);
      await act(async () => give());
      expect(host.textContent).toBe("Review for Ann");
    });

    it.each(["pointerdown", "keydown", "input", "wheel"])("moves nothing when it lands after a %s that followed the message, until the next press", async (doing) => {
      const { give, press } = await pressed();
      await wait(TELL_MS);
      window.dispatchEvent(new Event(doing));
      await act(async () => give());
      await wait(1_000);
      expect(host.textContent).toBe("Photos");
      await act(async () => press());
      expect(host.textContent).toBe("Review for Ann");
    });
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
    await mount(parts);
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
