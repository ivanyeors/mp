const QUICK_WAITS_MS = [1000, 2000, 4000, 8000, 16_000];
const STEADY_WAIT_MS = 60_000;
const NUDGE_GAP_MS = 20_000;
const NUDGES = ["focus", "pointerdown", "keydown"] as const;

export type PersistentLoad<T> = (() => Promise<T>) & {
  readonly value: T | undefined;
  now(): Promise<T>;
};

export function persistently<T>(load: () => Promise<T>): PersistentLoad<T> {
  let value: T | undefined;
  let trying: Promise<T> | null = null;
  let triedAt = 0;
  let quickTries = 0;
  let stopWaiting: (() => void) | null = null;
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

  const waitToRetry = () => {
    stopWaiting?.();
    let overdue = false;
    const retry = () => {
      if (document.hidden || !navigator.onLine) {
        overdue = true;
        return;
      }
      if (quickTries < QUICK_WAITS_MS.length) quickTries += 1;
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
  return Object.defineProperty(Object.assign(ask, { now }), "value", { get: () => value }) as PersistentLoad<T>;
}
