export interface GuideCardState {
  open: boolean;
  minimised: boolean;
  guide: string | null;
  task: string | null;
  step: number;
  x: number | null;
  y: number | null;
}

export const GUIDE_CARD_KEY = "mp.admin.guide-card.v1";

export const CLOSED_CARD: GuideCardState = { open: false, minimised: false, guide: null, task: null, step: 0, x: null, y: null };

export function parseCardState(raw: string | null | undefined): GuideCardState {
  if (!raw) return CLOSED_CARD;
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== "object") return CLOSED_CARD;
    const o = v as Record<string, unknown>;
    const text = (k: string) => (typeof o[k] === "string" && o[k] ? (o[k] as string) : null);
    const coord = (k: string) => (typeof o[k] === "number" && Number.isFinite(o[k]) ? (o[k] as number) : null);
    const guide = text("guide");
    if (o.open !== true || !guide) return { ...CLOSED_CARD, x: coord("x"), y: coord("y") };
    const step = typeof o.step === "number" && Number.isInteger(o.step) && o.step >= 0 ? o.step : 0;
    return { open: true, minimised: o.minimised === true, guide, task: text("task"), step, x: coord("x"), y: coord("y") };
  } catch {
    return CLOSED_CARD;
  }
}

let state: GuideCardState | null = null;
const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function read(): GuideCardState {
  if (state) return state;
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(GUIDE_CARD_KEY) ?? null;
  } catch {
    raw = null;
  }
  state = parseCardState(raw);
  return state;
}

function write(next: GuideCardState) {
  state = next;
  try {
    storage()?.setItem(GUIDE_CARD_KEY, JSON.stringify(next));
  } catch {
    state = next;
  }
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key !== GUIDE_CARD_KEY) return;
  state = parseCardState(event.newValue);
  for (const listener of listeners) listener();
}

export function subscribeGuideCard(listener: () => void): () => void {
  if (listeners.size === 0 && typeof window !== "undefined") window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export function guideCardSnapshot(): GuideCardState {
  return read();
}

export function guideCardServerSnapshot(): GuideCardState {
  return CLOSED_CARD;
}

export function openGuide(guide: string) {
  write({ ...read(), open: true, minimised: false, guide, task: null, step: 0 });
}

export function openGuideTask(guide: string, task: string) {
  write({ ...read(), open: true, minimised: false, guide, task, step: 0 });
}

export function showGuideTasks() {
  write({ ...read(), task: null, step: 0 });
}

export function goToGuideStep(step: number) {
  write({ ...read(), step: Math.max(0, step) });
}

export function setGuideCardMinimised(minimised: boolean) {
  write({ ...read(), minimised });
}

export function moveGuideCard(x: number, y: number) {
  write({ ...read(), x: Math.round(x), y: Math.round(y) });
}

export function closeGuideCard() {
  const { x, y } = read();
  write({ ...CLOSED_CARD, x, y });
}

export function resetGuideCardForTest() {
  state = null;
  listeners.clear();
}
