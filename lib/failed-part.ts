import type { PersistentLoad } from "@/lib/persistent-load";

export type FailedPartText = "asked" | "inCart" | "late";
export type FailedPart = { text: FailedPartText; pathname: string; home: HTMLElement };

const OPEN_DIALOG = ":is([role=dialog],[role=alertdialog])[data-state=open]";

let shown: FailedPart | null = null;
const listeners = new Set<() => void>();

function show(next: FailedPart | null) {
  if (shown === next) return;
  shown = next;
  for (const listener of listeners) listener();
}

export const failedPart = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  current: () => shown,
  dismiss: () => show(null),
};

export function reportFailedPart(parts: PersistentLoad<unknown>[], text: FailedPartText) {
  const home = [...document.querySelectorAll<HTMLElement>(OPEN_DIALOG)].at(-1) ?? document.body;
  const report = { text, pathname: window.location.pathname, home };
  show(report);
  void Promise.all(parts.map((part) => part())).then(() => {
    if (shown === report) show(null);
  });
}

export function tellIfLate(part: PersistentLoad<unknown>): () => void {
  return part.whenLate(() => {
    if (!shown) reportFailedPart([part], "late");
  });
}
