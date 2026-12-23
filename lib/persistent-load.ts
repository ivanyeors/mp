const FIRST_WAIT_MS = 1000;
const LONGEST_WAIT_MS = 30_000;
const WORTH_ANOTHER_TRY = ["online", "focus", "pointerdown", "keydown"] as const;

export type PersistentLoad<T> = (() => Promise<T>) & { readonly loaded: boolean };

export function persistently<T>(load: () => Promise<T>): PersistentLoad<T> {
  let result: Promise<T> | null = null;
  let loaded = false;
  let tryAgain: (() => void) | null = null;

  const nextTry = (wait: number) =>
    new Promise<void>((resolve) => {
      const onVisible = () => {
        if (document.visibilityState === "visible") go();
      };
      const go = () => {
        window.clearTimeout(timer);
        for (const event of WORTH_ANOTHER_TRY) window.removeEventListener(event, go);
        document.removeEventListener("visibilitychange", onVisible);
        tryAgain = null;
        resolve();
      };
      const timer = window.setTimeout(go, wait);
      for (const event of WORTH_ANOTHER_TRY) window.addEventListener(event, go, { passive: true });
      document.addEventListener("visibilitychange", onVisible);
      tryAgain = go;
    });

  const loadUntilItWorks = async (): Promise<T> => {
    for (let wait = FIRST_WAIT_MS; ; wait = Math.min(wait * 2, LONGEST_WAIT_MS)) {
      try {
        const value = await load();
        loaded = true;
        return value;
      } catch (error) {
        if (typeof window === "undefined") throw error;
        await nextTry(wait);
      }
    }
  };

  const ask = () => {
    if (result) tryAgain?.();
    else result = loadUntilItWorks();
    return result;
  };
  return Object.defineProperty(ask, "loaded", { get: () => loaded }) as PersistentLoad<T>;
}
