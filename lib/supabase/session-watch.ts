import { tellIfLate } from "@/lib/failed-part";
import { persistently } from "@/lib/persistent-load";
import type { createSupabaseBrowserClient } from "./browser";

type BrowserClient = ReturnType<typeof createSupabaseBrowserClient>;

const SESSION_COOKIE = /(?:^|;\s*)(sb-[^=;]+-auth-token)(?:\.\d+)?=/;

export function hasSessionCookie(): boolean {
  return typeof document !== "undefined" && SESSION_COOKIE.test(document.cookie);
}

function storageKey(): string | null {
  try {
    return `sb-${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL as string).hostname.split(".")[0]}-auth-token`;
  } catch {
    return null;
  }
}

let clientMade = false;
const waiting = new Set<() => void>();
let stopListening: (() => void) | null = null;

function wake() {
  stopListening?.();
  stopListening = null;
  const due = [...waiting];
  waiting.clear();
  for (const fn of due) fn();
}

export function noteBrowserClient() {
  if (clientMade || typeof window === "undefined") return;
  clientMade = true;
  if (waiting.size > 0) queueMicrotask(wake);
}

function listen() {
  const onVisible = () => {
    if (hasSessionCookie()) wake();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);
  const key = storageKey();
  const channel = key && typeof BroadcastChannel === "function" ? new BroadcastChannel(key) : null;
  channel?.addEventListener("message", wake);
  stopListening = () => {
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", onVisible);
    channel?.close();
  };
}

const loadBrowser = persistently(() => import("@/lib/supabase/browser"));

if (hasSessionCookie()) {
  void loadBrowser();
  tellIfLate(loadBrowser);
}

export function watchSession(start: (client: BrowserClient) => (() => void) | void): () => void {
  let cancelled = false;
  let cleanup: (() => void) | void;
  const run = () => {
    void loadBrowser().then((m) => {
      if (!cancelled) cleanup = start(m.createSupabaseBrowserClient());
    });
  };
  if (clientMade || hasSessionCookie()) run();
  else {
    waiting.add(run);
    if (!stopListening) listen();
  }
  return () => {
    cancelled = true;
    waiting.delete(run);
    if (waiting.size === 0) {
      stopListening?.();
      stopListening = null;
    }
    cleanup?.();
  };
}
