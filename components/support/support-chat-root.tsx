"use client";

import { useEffect, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { MessageCircleMore } from "lucide-react";
import { openWhenLoaded } from "@/lib/open-when-loaded";
import { persistently } from "@/lib/persistent-load";
import { useWarmUp } from "@/hooks/use-warm-up";
import { useScreenBottomPin } from "@/hooks/use-screen-bottom-pin";
import { stripLocale } from "@/lib/i18n/routing";
import { isMarketingRoute } from "@/lib/routing/is-marketing-route";
import type { SupportChatState } from "./support-chat-engine";

export const STORAGE_KEY = "mp.supportChat";

let enabled = false;
let openOnLoad = false;
let state: SupportChatState | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function enableSupportChat() {
  if (enabled) return;
  enabled = true;
  emit();
}

export function openSupportChat() {
  if (state) return state.setView("open");
  openWhenLoaded([loadEngine], () => {
    if (state) return state.setView("open");
    openOnLoad = true;
    enableSupportChat();
  });
}

export function shouldOpenOnLoad() {
  return openOnLoad;
}

export function clearOpenOnLoad() {
  openOnLoad = false;
}

export function publishSupportChat(next: SupportChatState | null) {
  state = next;
  emit();
}

export function useSupportChatState(): SupportChatState | null {
  return useSyncExternalStore(subscribe, () => state, () => null);
}

const loadEngine = persistently(() => import("./support-chat-engine"));
const SupportChatEngine = dynamic(loadEngine, { ssr: false });
const loadEngineSoon = () => void loadEngine();

export function SupportChatRoot() {
  const on = useSyncExternalStore(subscribe, () => enabled, () => false);
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(STORAGE_KEY)) enableSupportChat();
    } catch {}
  }, []);
  return (
    <>
      <SupportChatLaunchButton />
      {on ? <SupportChatEngine /> : null}
    </>
  );
}

const LAUNCH_GRADIENT = "linear-gradient(160deg, #001736 0%, #06275a 45%, #18478f 78%, #2B69BC 100%)";
const LAUNCH_SHADOW =
  "inset 1px 1px 1.8px 0px rgba(194, 220, 255, 0.5), inset -4px 13px 28.4px 0px rgba(102, 167, 255, 0.5), 0 18px 40px -16px rgba(0,23,54,0.7)";

function SupportChatLaunchButton() {
  const chat = useSupportChatState();
  const pathname = usePathname() ?? "/";
  const pin = useScreenBottomPin<HTMLButtonElement>();
  const offered = isMarketingRoute(stripLocale(pathname));
  useWarmUp(loadEngine, offered);
  if (!offered) return null;
  if (chat && chat.view !== "closed") return null;
  return (
    <button
      ref={pin}
      type="button"
      onClick={openSupportChat}
      onPointerEnter={loadEngineSoon}
      onFocus={loadEngineSoon}
      aria-label="Chat with us"
      className="fixed right-4 z-50 flex size-14 items-center justify-center rounded-full text-white transition-transform hover:-translate-y-0.5 active:scale-[0.97] md:right-6"
      style={{
        backgroundImage: LAUNCH_GRADIENT,
        boxShadow: LAUNCH_SHADOW,
        bottom:
          "calc(max(var(--safe-bottom), var(--app-dock-clearance), var(--mobile-bottom-bar-height, 0px)) + var(--analytics-notice-clearance, 0px) + 1rem - var(--screen-pin-offset, 0px))",
      }}
    >
      <MessageCircleMore className="size-6" aria-hidden="true" />
    </button>
  );
}
