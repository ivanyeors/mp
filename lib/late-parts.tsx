"use client";

import { use, useState, useSyncExternalStore, type ComponentType } from "react";

const TRIES = 3;
const PAUSE_MS = 600;
const SETTLE_MS = 800;
const IDLE_WITHIN_MS = 2000;

const settled = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

const idle = () =>
  new Promise<unknown>((resolve) => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(resolve, { timeout: IDLE_WITHIN_MS });
    else setTimeout(resolve, 0);
  });

async function withRetries<T>(load: () => Promise<T>, tries: number): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await load();
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS * attempt));
    }
  }
}

export function lateParts<Parts extends object>(load: () => Promise<Parts>, onFailure?: () => void) {
  let loaded: Parts | null = null;
  let loading: Promise<Parts> | null = null;
  let warming = false;
  let failedBefore = false;
  let toldOf: Promise<Parts> | null = null;
  const listeners = new Set<() => void>();

  const isLoaded = () => loaded !== null;

  const preload = (): Promise<Parts> => {
    loading ??= withRetries(load, failedBefore ? 1 : TRIES).then(
      (parts) => {
        loaded = parts;
        listeners.forEach((tell) => tell());
        return parts;
      },
      (error) => {
        loading = null;
        failedBefore = true;
        throw error;
      },
    );
    return loading;
  };

  const loadOrTell = () => {
    const attempt = preload();
    if (attempt === toldOf) return;
    toldOf = attempt;
    attempt.catch(() => onFailure?.());
  };

  const subscribe = (tell: () => void) => {
    listeners.add(tell);
    return () => void listeners.delete(tell);
  };

  const subscribeAndLoad = (tell: () => void) => {
    loadOrTell();
    return subscribe(tell);
  };

  return {
    preload,
    isLoaded,
    loadOrTell,
    warm() {
      if (warming || loading) return;
      warming = true;
      void settled()
        .then(idle)
        .then(preload)
        .catch(() => undefined)
        .finally(() => {
          warming = false;
        });
    },
    whenLoaded(then: () => void, otherwise?: () => void) {
      if (isLoaded()) return then();
      if (!otherwise) loadOrTell();
      void preload().then(then, otherwise ?? (() => undefined));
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
        const Part = (loaded ?? use(preload()))[name] as ComponentType<object>;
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
