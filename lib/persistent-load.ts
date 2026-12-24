const QUICK_WAITS_MS = [1000, 2000, 4000, 8000, 16_000];
const STEADY_WAIT_MS = 60_000;
const NUDGE_GAP_MS = 20_000;
const NUDGES = ["focus", "pointerdown", "keydown"] as const;

export type PersistentLoad<T> = (() => Promise<T>) & {
  readonly value: T | undefined;
  now(): Promise<T>;
  whenLate(tell: () => void): () => void;
};

export function persistently<T>(load: () => Promise<T>): PersistentLoad<T> {
  let value: T | undefined;
  let trying: Promise<T> | null = null;
  let triedAt = 0;
  let quickTries = 0;
  let stopWaiting: (() => void) | null = null;
  const toTell = new Set<() => void>();
  let arrive: (value: T) => void = () => undefined;
  const arrived = new Promise<T>((resolve) => {
    arrive = resolve;
  });

  const now = () => {
    stopWaiting?.();
    if (!trying) triedAt = Date.now();
    trying ??= load().then(
      (loaded) => {
        value = loaded;
        toTell.clear();
        arrive(loaded);
        return loaded;
      },
      (error: unknown) => {
        trying = null;
        if (typeof window !== "undefined") waitToRetry();
        throw error;
      },
    );
    return trying;
  };
  const inBackground = () => void now().catch(() => undefined);
  const isLate = () => quickTries === QUICK_WAITS_MS.length && value === undefined;

  const waitToRetry = () => {
    if (isLate()) {
      const due = [...toTell];
      toTell.clear();
      for (const tell of due) tell();
    }
    let overdue = false;
    const retry = () => {
      if (document.hidden || !navigator.onLine) {
        overdue = true;
        return;
      }
      if (!isLate()) quickTries += 1;
      inBackground();
    };
    const nudge = () => {
      if (overdue || Date.now() - triedAt >= NUDGE_GAP_MS) retry();
    };
    const timer = window.setTimeout(retry, QUICK_WAITS_MS[quickTries] ?? STEADY_WAIT_MS);
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", nudge);
    for (const type of NUDGES) window.addEventListener(type, nudge, true);
    stopWaiting = () => {
      stopWaiting = null;
      window.clearTimeout(timer);
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", nudge);
      for (const type of NUDGES) window.removeEventListener(type, nudge, true);
    };
  };

  const ask = () => {
    if (typeof window === "undefined") return now();
    if (!trying && !stopWaiting) inBackground();
    return arrived;
  };
  const whenLate = (tell: () => void) => {
    if (isLate()) tell();
    else if (value === undefined) toTell.add(tell);
    return () => void toTell.delete(tell);
  };
  return Object.defineProperty(Object.assign(ask, { now, whenLate }), "value", { get: () => value }) as PersistentLoad<T>;
}
