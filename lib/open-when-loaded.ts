import { failedPart, reportFailedPart, type FailedPartText } from "@/lib/failed-part";
import type { PersistentLoad } from "@/lib/persistent-load";

export const OPEN_WITHIN_MS = 5000;
export const SCROLLED_ON_PX = 50;

const ACTIONS = ["pointerdown", "keydown", "wheel"] as const;

let latest: object | null = null;
let expiry: number | undefined;
let askedAt = 0;

function scrolled() {
  if (Math.abs(window.scrollY - askedAt) >= SCROLLED_ON_PX) forget();
}

function forget() {
  latest = null;
  window.clearTimeout(expiry);
  for (const action of ACTIONS) window.removeEventListener(action, forget, true);
  window.removeEventListener("scroll", scrolled);
}

export function openWhenLoaded(
  parts: PersistentLoad<unknown>[],
  open: () => void,
  textIfNot: FailedPartText = "asked",
) {
  forget();
  const show = () => {
    failedPart.dismiss();
    open();
  };
  if (parts.every((part) => part.value !== undefined)) return show();

  const request = {};
  latest = request;
  askedAt = window.scrollY;
  for (const action of ACTIONS) window.addEventListener(action, forget, true);
  window.addEventListener("scroll", scrolled);
  const { pathname } = window.location;
  const isLatest = () => latest === request && window.location.pathname === pathname;
  let reported = false;
  const report = () => {
    if (reported || !isLatest() || !navigator.onLine) return;
    reported = true;
    reportFailedPart(parts, textIfNot);
  };
  expiry = window.setTimeout(() => {
    report();
    if (latest === request) forget();
  }, OPEN_WITHIN_MS);

  Promise.all(parts.map((part) => part.now())).catch(report);
  void Promise.all(parts.map((part) => part())).then(() => {
    if (latest !== request) return;
    const samePage = isLatest();
    forget();
    if (samePage) show();
  });
}
