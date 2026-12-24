import { isSavedAddress } from "./saved-routes";

export type FailedPage = "not-found" | "error";
export const failedPageMarker = (kind: FailedPage) => ({ "data-failed-page": kind });

type Address = { pathname: string; search: string };
type Browser = { refresh: () => void; loadAgain: () => void };

export const SERVER_KEEPS_FAILURE_MS = 1200;
const LOOK_EVERY_MS = 50;
const GIVE_UP_MS = 60_000;
const TAB_KEEPS_COPY_MS = 30_000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const shownFailure = () => document.querySelector<HTMLElement>("[data-failed-page]");
export const notFoundIsShown = () => shownFailure()?.dataset.failedPage === "not-found";
const isOpen = (at: Address) => window.location.pathname === at.pathname && window.location.search === at.search;

let latestMove = 0;
let openPage: Address | null = null;

const currentAddress = (): Address => ({ pathname: window.location.pathname, search: window.location.search });

export function pageIsOpen(): void {
  openPage = currentAddress();
}

let left: { address: string; kind: string | undefined; until: number } | null = null;

const isThereNow = async (address: string) => (await fetch(address, { method: "HEAD" }).catch(() => null))?.ok === true;

async function emptyCopiesOfFailures(move: number, browser: Browser): Promise<void> {
  if (!left || shownFailure()) return;
  if (Date.now() > left.until) {
    left = null;
    return;
  }
  if (left.kind === "not-found" && !(await isThereNow(left.address))) return;
  if (move !== latestMove) return;
  left = null;
  browser.refresh();
}

async function opened(to: Address, shown: HTMLElement | null, move: number): Promise<boolean> {
  for (let waited = 0; waited < GIVE_UP_MS; waited += LOOK_EVERY_MS) {
    await pause(LOOK_EVERY_MS);
    if (move !== latestMove) return false;
    if (isOpen(to) && !shown?.isConnected) return true;
  }
  return false;
}

async function moved(from: Address, to: Address, browser: Browser): Promise<number | null> {
  const move = ++latestMove;
  const shown = shownFailure();
  if (shown && isSavedAddress(from)) {
    left = { address: from.pathname + from.search, kind: shown.dataset.failedPage, until: Date.now() + TAB_KEEPS_COPY_MS };
  }
  if (!(await opened(to, shown, move))) return null;
  pageIsOpen();
  await emptyCopiesOfFailures(move, browser);
  return move;
}

export async function wentBack(browser: Browser): Promise<void> {
  const to = currentAddress();
  await moved(openPage ?? to, to, browser);
}

export async function followedLink({ pathname, search }: Address, browser: Browser, refreshOnceThere = false): Promise<void> {
  const from = currentAddress();
  const to = { pathname, search };
  if (isOpen(to)) return;
  const move = await moved(from, to, browser);
  if (move === null) return;
  if (refreshOnceThere) browser.refresh();
  if (!isSavedAddress(to)) return;

  await pause(SERVER_KEEPS_FAILURE_MS);
  if (move !== latestMove || !shownFailure()) return;
  const there = await isThereNow(pathname + search);
  const failure = shownFailure();
  if (!there || !failure || move !== latestMove || !isOpen(to)) return;
  if (failure.dataset.failedPage === "not-found") browser.loadAgain();
  else browser.refresh();
}
