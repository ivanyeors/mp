import type { PersistentLoad } from "@/lib/persistent-load";

const ACTIONS = ["pointerdown", "keydown"] as const;

let latest: object | null = null;
let failedOn: string | null = null;
const listeners = new Set<() => void>();

function setFailedOn(pathname: string | null) {
  if (failedOn === pathname) return;
  failedOn = pathname;
  for (const listener of listeners) listener();
}

export const failedPart = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  pathname: () => failedOn,
  dismiss: () => setFailedOn(null),
};

function forget() {
  latest = null;
  for (const action of ACTIONS) window.removeEventListener(action, forget, true);
}

export function openWhenLoaded(parts: PersistentLoad<unknown>[], open: () => void) {
  forget();
  const show = () => {
    failedPart.dismiss();
    open();
  };
  if (parts.every((part) => part.value !== undefined)) return show();

  const request = {};
  latest = request;
  for (const action of ACTIONS) window.addEventListener(action, forget, true);
  const { pathname } = window.location;
  const samePage = () => window.location.pathname === pathname;

  Promise.all(parts.map((part) => part.now())).catch(() => {
    if (navigator.onLine && samePage()) setFailedOn(pathname);
  });
  void Promise.all(parts.map((part) => part())).then(() => {
    if (latest !== request) return;
    forget();
    if (samePage()) show();
  });
}
