import { failedPart, reportFailedPart, type FailedPartText } from "@/lib/failed-part";
import type { PersistentLoad } from "@/lib/persistent-load";

export const LONGEST_WAIT_MS = 15_000;
export const SCROLLED_ON_PX = 50;

export const ACTIONS = ["pointerdown", "keydown", "wheel"] as const;

let latest: object | null = null;
let ceiling: number | undefined;
let askedAt = 0;

function scrolled() {
  if (Math.abs(window.scrollY - askedAt) >= SCROLLED_ON_PX) forget();
}

function forget() {
  latest = null;
  window.clearTimeout(ceiling);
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
  const settle = (then: () => void) => {
    if (latest !== request) return;
    forget();
    if (window.location.pathname === pathname) then();
  };
  const fail = () => settle(() => reportFailedPart(parts, textIfNot));
  ceiling = window.setTimeout(fail, LONGEST_WAIT_MS);
  Promise.all(parts.map((part) => part.now())).then(() => settle(show), fail);
}
