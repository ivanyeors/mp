import type { StarCatchSnapshot, StarCatchStore } from "@/lib/star-catch/store";

export const FINISH_MIN_MS = 900;

type Deps = {
  now(): number;
  setTimer(cb: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
};

const AFTER = new Set<StarCatchSnapshot["phase"]>(["result", "error", "name"]);

export function holdFinishing(store: Pick<StarCatchStore, "subscribe" | "getSnapshot">, deps: Deps) {
  let shown = store.getSnapshot();
  let since = shown.phase === "finishing" ? deps.now() : 0;
  let timer: unknown = null;
  const listeners = new Set<() => void>();

  const clear = () => {
    if (timer === null) return;
    deps.clearTimer(timer);
    timer = null;
  };
  const show = (next: StarCatchSnapshot) => {
    if (next === shown) return;
    shown = next;
    for (const l of [...listeners]) l();
  };
  const onStore = () => {
    const raw = store.getSnapshot();
    if (raw.phase === "finishing") {
      if (shown.phase !== "finishing") since = deps.now();
      clear();
      show(raw);
      return;
    }
    if (AFTER.has(raw.phase) && (shown.phase === "finishing" || timer !== null)) {
      const wait = since + FINISH_MIN_MS - deps.now();
      if (wait > 0) {
        if (timer === null) {
          timer = deps.setTimer(() => {
            timer = null;
            show(store.getSnapshot());
          }, wait);
        }
        return;
      }
    }
    clear();
    show(raw);
  };
  const unsubscribe = store.subscribe(onStore);

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => shown,
    dispose() {
      clear();
      unsubscribe();
      listeners.clear();
    },
  };
}
