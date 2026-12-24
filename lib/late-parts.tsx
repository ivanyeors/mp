"use client";

import { use, useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";

const TRIES = 3;
const PAUSE_MS = 600;
export const SETTLE_WITHIN_MS = 10_000;
export const TELL_MS = 15_000;
const DOINGS = ["pointerdown", "keydown", "input"] as const;
const SETTLE_MS = 800;
const IDLE_WITHIN_MS = 2000;
export const FIRST_WAIT_MS = 5_000;
export const LONGEST_WAIT_MS = 60_000;

const settled = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

const idle = () =>
  new Promise<unknown>((resolve) => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(resolve, { timeout: IDLE_WITHIN_MS });
    else setTimeout(resolve, 0);
  });

const canTry = () => typeof window === "undefined" || (navigator.onLine !== false && document.visibilityState !== "hidden");

const untilOnlineOr = (ms: number) =>
  new Promise<void>((resolve) => {
    const go = () => {
      clearTimeout(timer);
      window.removeEventListener("online", go);
      resolve();
    };
    const timer = setTimeout(go, ms);
    window.addEventListener("online", go);
  });

const untilItCanTry = () =>
  new Promise<void>((resolve) => {
    const look = () => {
      if (!canTry()) return;
      window.removeEventListener("online", look);
      document.removeEventListener("visibilitychange", look);
      resolve();
    };
    window.addEventListener("online", look);
    document.addEventListener("visibilitychange", look);
    look();
  });

const inWindow = typeof window !== "undefined";
const never = () => () => undefined;

export type Stuck = { tryAgain: () => void; arrived: Promise<unknown> };
export type WaitPhase = "opening" | "stuck" | "trying";

export function lateParts<Parts extends object>(
  load: () => Promise<Parts>,
  notices: { pressFailed?: () => void; pageStuck?: (stuck: Stuck) => void } = {},
) {
  let loaded: Parts | null = null;
  let loading: Promise<Parts> | null = null;
  let warming = false;
  let keepsTrying = false;
  let hydrationWaits = false;
  let telling = false;
  let told = false;
  let dropped = false;
  let phase: WaitPhase = "opening";
  let waiting: Promise<void> | null = null;
  let opening: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  let tellArrived!: (parts: Parts) => void;
  const arrived = new Promise<Parts>((resolve) => (tellArrived = resolve));
  let hasFailed = false;
  let tellFailed!: () => void;
  const firstFailure = new Promise<void>((resolve) => (tellFailed = resolve));

  const isLoaded = () => loaded !== null;
  const tellAll = () => listeners.forEach((tell) => tell());

  const arrive = (parts: Parts) => {
    if (loaded) return;
    loaded = parts;
    unwatch();
    // ponytail: the status React's use() reads, so a promise that has landed never suspends
    Object.assign(arrived, { status: "fulfilled", value: parts });
    tellArrived(parts);
    tellAll();
  };

  const tryOnce = async () => {
    try {
      const parts = await load();
      arrive(parts);
      return parts;
    } catch (error) {
      hasFailed = true;
      tellFailed();
      throw error;
    }
  };

  const cycle = async (tries: number) => {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await tryOnce();
      } catch (error) {
        if (attempt >= tries || !canTry()) throw error;
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS * attempt));
      }
    }
  };

  const preload = (): Promise<Parts> => {
    if (loaded) return arrived;
    if (loading) return loading;
    const mine = cycle(hasFailed ? 1 : TRIES);
    const over = () => {
      if (loading === mine) loading = null;
    };
    mine.then(over, over);
    return (loading = mine);
  };

  const preloadQuietly = () => preload().then(() => undefined, () => undefined);

  const outcome = (): Promise<"here" | "failed" | "slow"> => {
    const attempt = preload();
    return new Promise((resolve) => {
      const limit = setTimeout(() => {
        if (loading === attempt) loading = null;
        hasFailed = true;
        resolve("slow");
      }, TELL_MS);
      const end = (how: "here" | "failed") => () => {
        clearTimeout(limit);
        resolve(how);
      };
      void arrived.then(end("here"));
      attempt.catch(end("failed"));
    });
  };

  const isWanted = () => hydrationWaits || listeners.size > 0;

  const keepTrying = async () => {
    if (keepsTrying) return;
    keepsTrying = true;
    for (let wait = FIRST_WAIT_MS; !isLoaded(); wait = Math.min(wait * 2, LONGEST_WAIT_MS)) {
      await Promise.race([untilOnlineOr(wait), arrived]);
      await Promise.race([untilItCanTry(), arrived]);
      if (!isWanted()) opening = null;
      if (isLoaded() || !isWanted()) break;
      await outcome();
    }
    keepsTrying = false;
  };

  const turn = (next: WaitPhase) => {
    if (phase === next) return;
    phase = next;
    tellAll();
  };

  const waitThenTell = () => {
    waiting ??= (async () => {
      if (phase === "stuck") turn("trying");
      if ((await outcome()) !== "here") {
        void keepTrying();
        turn("stuck");
      }
      waiting = null;
    })();
    return waiting;
  };

  const opened = () => {
    if (loaded) return arrived;
    if (!opening) {
      phase = "opening";
      const mine = waitThenTell();
      void mine.then(() => Object.assign(mine, { status: "fulfilled", value: undefined }));
      opening = mine;
    }
    return opening;
  };

  const hydrated = () => {
    if (!hydrationWaits && !loaded) {
      hydrationWaits = true;
      const wait = async () => {
        await waitThenTell();
        if (!loaded) notices.pageStuck?.({ tryAgain: () => void wait(), arrived });
      };
      void wait();
    }
    return arrived;
  };

  const didSomething = () => {
    unwatch();
    dropped = true;
  };
  const watch = () => DOINGS.forEach((name) => window.addEventListener(name, didSomething, true));
  function unwatch() {
    if (inWindow) DOINGS.forEach((name) => window.removeEventListener(name, didSomething, true));
  }

  const loadOrTell = () => {
    unwatch();
    told = false;
    if (dropped) {
      dropped = false;
      tellAll();
    }
    if (loaded || telling) return;
    telling = true;
    void outcome().then((how) => {
      telling = false;
      if (how === "here") return;
      told = true;
      watch();
      notices.pressFailed?.();
    });
  };

  const subscribe = (tell: () => void) => {
    listeners.add(tell);
    if (phase === "stuck" && !loaded) void keepTrying();
    return () => {
      listeners.delete(tell);
      if (listeners.size === 0) opening = null;
    };
  };

  const subscribeAndLoad = (tell: () => void) => {
    if (dropped) {
      dropped = false;
      if (told && !loaded) watch();
    }
    void preloadQuietly();
    return subscribe(tell);
  };

  const canGoOn = () => isLoaded() && !dropped;
  const useLoaded = () => useSyncExternalStore(subscribe, isLoaded, isLoaded);

  function Opens({ when, waiting: wait, children }: { when: boolean; waiting: ReactNode; children: ReactNode }) {
    const hydrating = useSyncExternalStore(never, () => false, () => true);
    const here = useLoaded();
    if (!when) return children;
    if (!inWindow) {
      if (!loaded) use(preload());
      return children;
    }
    use<unknown>(hydrating ? hydrated() : opened());
    return here || loaded ? children : wait;
  }

  let presses = 0;

  return {
    preload,
    preloadQuietly,
    isLoaded,
    loadOrTell,
    useLoaded,
    Opens,
    tellWhenStuck: () => void waitThenTell(),
    usePhase: () => useSyncExternalStore(subscribe, () => phase, () => phase),
    warm() {
      if (warming || loading) return;
      warming = true;
      void settled()
        .then(idle)
        .then(preloadQuietly)
        .finally(() => {
          warming = false;
        });
    },
    whenLoaded(then: () => void) {
      presses += 1;
      const mine = presses;
      loadOrTell();
      if (isLoaded()) return then();
      void arrived.then(() => {
        if (mine === presses && !dropped) then();
      });
    },
    afterFirstTry(then: () => void) {
      if (isLoaded()) return then();
      void preloadQuietly();
      const limit = new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, SETTLE_WITHIN_MS);
        void Promise.race([arrived, firstFailure]).then(() => clearTimeout(timer));
      });
      void Promise.race([arrived, firstFailure, limit]).then(() => {
        then();
        if (!isLoaded()) void keepTrying();
      });
    },
    useShownStep<Step extends string>(asked: Step, needsParts: (step: Step) => boolean): Step {
      const needed = needsParts(asked);
      const ready = useSyncExternalStore(needed ? subscribeAndLoad : subscribe, canGoOn, canGoOn) || !needed;
      const [shown, setShown] = useState(asked);
      if (ready && shown !== asked) setShown(asked);
      return ready ? asked : shown;
    },
    part<Name extends keyof Parts>(name: Name): Parts[Name] {
      function LatePart(props: object) {
        if (!loaded) void preloadQuietly();
        const Part = (loaded ?? use(inWindow ? arrived : preload()))[name] as ComponentType<object>;
        return <Part {...props} />;
      }
      return LatePart as Parts[Name];
    },
    call<Name extends keyof Parts>(name: Name): Parts[Name] {
      const lateCall = (...args: unknown[]) => {
        if (!loaded) throw new Error(`${String(name)} was called before its part of the page loaded`);
        return (loaded[name] as (...a: unknown[]) => unknown)(...args);
      };
      return lateCall as Parts[Name];
    },
  };
}
