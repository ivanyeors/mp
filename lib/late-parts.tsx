"use client";

import { use, useState, useSyncExternalStore, type ComponentType } from "react";

const TRIES = 3;
const PAUSE_MS = 600;
export const TRY_LIMIT_MS = 10_000;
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

class TookTooLong extends Error {}

export type Stuck = { tryAgain: () => void; arrived: Promise<unknown> };

export function lateParts<Parts extends object>(
  load: () => Promise<Parts>,
  notices: { pressFailed?: () => void; pageStuck?: (stuck: Stuck) => void } = {},
) {
  let loaded: Parts | null = null;
  let loading: Promise<Parts> | null = null;
  let warming = false;
  let failedBefore = false;
  let keepsTrying = false;
  let opening = false;
  let toldOf: Promise<Parts> | null = null;
  const listeners = new Set<() => void>();
  let tellArrived!: (parts: Parts) => void;
  const arrived = new Promise<Parts>((resolve) => (tellArrived = resolve));

  const isLoaded = () => loaded !== null;

  const arrive = (parts: Parts) => {
    if (loaded) return;
    loaded = parts;
    // ponytail: the status React's use() reads, so a promise that has landed never suspends
    Object.assign(arrived, { status: "fulfilled", value: parts });
    tellArrived(parts);
    listeners.forEach((tell) => tell());
  };

  const tryOnce = () =>
    new Promise<Parts>((resolve, reject) => {
      const limit = setTimeout(() => reject(new TookTooLong()), TRY_LIMIT_MS);
      load()
        .then((parts) => {
          arrive(parts);
          resolve(parts);
        }, reject)
        .finally(() => clearTimeout(limit));
    });

  const cycle = async (tries: number) => {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await tryOnce();
      } catch (error) {
        if (attempt >= tries || error instanceof TookTooLong || !canTry()) throw error;
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS * attempt));
      }
    }
  };

  const preload = (): Promise<Parts> => {
    if (loaded) return arrived;
    loading ??= cycle(failedBefore ? 1 : TRIES).catch((error) => {
      loading = null;
      failedBefore = true;
      throw error;
    });
    return loading;
  };

  const preloadQuietly = () => preload().then(() => undefined, () => undefined);

  const keepTrying = async () => {
    if (keepsTrying) return;
    keepsTrying = true;
    for (let wait = FIRST_WAIT_MS; !isLoaded(); wait = Math.min(wait * 2, LONGEST_WAIT_MS)) {
      await Promise.race([untilOnlineOr(wait), arrived]);
      await Promise.race([untilItCanTry(), arrived]);
      await preloadQuietly();
    }
  };

  const tellStuck = () => notices.pageStuck?.({ tryAgain: () => void preload().catch(tellStuck), arrived });

  const useParts = (needed = true): Parts | null => {
    if (!needed) return loaded;
    if (typeof window === "undefined") return loaded ?? use(preload());
    if (!opening && !loaded) {
      opening = true;
      preload().catch(() => {
        tellStuck();
        void keepTrying();
      });
    }
    // ponytail: use() runs on every render, loaded or not: React replays a suspended render and breaks if it is skipped then
    return use(arrived);
  };

  const loadOrTell = () => {
    const attempt = preload();
    if (attempt === toldOf) return;
    toldOf = attempt;
    attempt.catch(() => notices.pressFailed?.());
  };

  const subscribe = (tell: () => void) => {
    listeners.add(tell);
    return () => void listeners.delete(tell);
  };

  const subscribeAndLoad = (tell: () => void) => {
    void preloadQuietly();
    return subscribe(tell);
  };

  return {
    preload,
    preloadQuietly,
    isLoaded,
    useParts,
    loadOrTell,
    useLoaded: () => useSyncExternalStore(subscribe, isLoaded, isLoaded),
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
      if (isLoaded()) return then();
      loadOrTell();
      void preload().then(then, () => undefined);
    },
    afterFirstTry(then: () => void) {
      if (isLoaded()) return then();
      preload().then(then, () => {
        then();
        void keepTrying();
      });
    },
    useShownStep<Step extends string>(asked: Step, needsParts: (step: Step) => boolean): Step {
      const needed = needsParts(asked);
      const ready = useSyncExternalStore(needed ? subscribeAndLoad : subscribe, isLoaded, isLoaded) || !needed;
      const [shown, setShown] = useState(asked);
      if (ready && shown !== asked) setShown(asked);
      return ready ? asked : shown;
    },
    part<Name extends keyof Parts>(name: Name): Parts[Name] {
      function LatePart(props: object) {
        const Part = useParts()![name] as ComponentType<object>;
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
