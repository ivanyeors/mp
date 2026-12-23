const FIRST_WAIT_MS = 1000;
const BACKGROUND_TRIES = 5;

export type PersistentLoad<T> = (() => Promise<T>) & {
  readonly value: T | undefined;
  now(): Promise<T>;
};

export function persistently<T>(load: () => Promise<T>): PersistentLoad<T> {
  let value: T | undefined;
  let trying: Promise<T> | null = null;
  let stopWaiting: (() => void) | null = null;
  let triesLeft = BACKGROUND_TRIES;
  let wait = FIRST_WAIT_MS;
  let arrive: (value: T) => void = () => undefined;
  const arrived = new Promise<T>((resolve) => {
    arrive = resolve;
  });

  const now = () => {
    stopWaiting?.();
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
    const gaveUp = triesLeft === 0;
    const retry = () => {
      if (document.hidden || !navigator.onLine) return;
      if (!gaveUp) triesLeft -= 1;
      inBackground();
    };
    const timer = gaveUp ? undefined : window.setTimeout(retry, wait);
    wait *= 2;
    window.addEventListener("online", retry);
    if (!gaveUp) {
      window.addEventListener("focus", retry);
      document.addEventListener("visibilitychange", retry);
    }
    stopWaiting = () => {
      stopWaiting = null;
      window.clearTimeout(timer);
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  };

  const ask = () => {
    if (typeof window === "undefined") return now();
    if (!trying && !stopWaiting) inBackground();
    return arrived;
  };
  return Object.defineProperty(Object.assign(ask, { now }), "value", { get: () => value }) as PersistentLoad<T>;
}
