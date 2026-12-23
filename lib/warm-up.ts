type Load = () => Promise<unknown>;

const AFTER_LOAD_MS = 2000;
const LONGEST_TURN_MS = 5000;
const FIRST_TOUCH = ["pointerdown", "pointermove", "touchstart", "keydown", "scroll"] as const;

const queue: Load[] = [];
let state: "waiting" | "armed" | "running" | "idle" = "waiting";

export function whenIdle(fn: () => void, timeout = 1000): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 200);
  return () => window.clearTimeout(id);
}

function runNext() {
  const load = queue.shift();
  if (!load) {
    state = "idle";
    return;
  }
  state = "running";
  whenIdle(() => {
    let movedOn = false;
    const moveOn = () => {
      if (movedOn) return;
      movedOn = true;
      window.clearTimeout(stuck);
      runNext();
    };
    const stuck = window.setTimeout(moveOn, LONGEST_TURN_MS);
    load().then(moveOn, moveOn);
  });
}

function savesData(): boolean {
  return Boolean((navigator as { connection?: { saveData?: boolean } }).connection?.saveData);
}

function arm() {
  state = "armed";
  let timer: number | undefined;
  const start = () => {
    for (const type of FIRST_TOUCH) window.removeEventListener(type, start, true);
    window.removeEventListener("load", afterLoad);
    window.clearTimeout(timer);
    runNext();
  };
  const afterLoad = () => {
    timer = window.setTimeout(start, AFTER_LOAD_MS);
  };
  for (const type of FIRST_TOUCH) window.addEventListener(type, start, { capture: true, passive: true });
  if (savesData()) return;
  if (document.readyState === "complete") afterLoad();
  else window.addEventListener("load", afterLoad, { once: true });
}

export function warmUp(load: Load) {
  queue.push(load);
  if (state === "waiting") arm();
  else if (state === "idle") runNext();
}
