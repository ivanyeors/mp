"use client";

import { createContext, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

import { stripLocale } from "@/lib/i18n/routing";
import { linkFollowedInTab, noteLinkFollowed } from "@/lib/routing/followed-link";

const WAITING_AFTER_MS = 100;

const inAdminPanel = (pathname: string) => /^\/settings(\/|$)/.test(stripLocale(pathname));

let historyMoves = 0;
function onHistoryMove(changed: () => void) {
  const moved = () => {
    historyMoves += 1;
    changed();
  };
  window.addEventListener("popstate", moved);
  return () => window.removeEventListener("popstate", moved);
}

export const WaitingForPage = createContext<string | null>(null);

export function FollowedLinks({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const moves = useSyncExternalStore(onHistoryMove, () => historyMoves, () => 0);
  const place = `${moves} ${pathname}`;
  const [waiting, setWaiting] = useState<{ place: string; to: string | null }>({ place, to: null });
  if (waiting.place !== place) setWaiting({ place, to: null });
  const timer = useRef(0);

  const beforeFollowing = (event: MouseEvent) => {
    const link = linkFollowedInTab(event.nativeEvent);
    if (!link) return;
    noteLinkFollowed();
    if (inAdminPanel(pathname) && !inAdminPanel(link.pathname)) router.refresh();
  };

  const afterFollowing = (event: MouseEvent) => {
    window.clearTimeout(timer.current);
    if (waiting.to) setWaiting({ place, to: null });
    const link = linkFollowedInTab(event.nativeEvent);
    if (!link || !event.defaultPrevented || (event.target as Element).closest("button") || link.pathname === pathname) return;
    const to = link.pathname;
    timer.current = window.setTimeout(() => setWaiting((now) => (now.place === place ? { place, to } : now)), WAITING_AFTER_MS);
  };

  return (
    <WaitingForPage value={waiting.place === place ? waiting.to : null}>
      <div style={{ display: "contents" }} onClickCapture={beforeFollowing} onClick={afterFollowing}>
        {children}
      </div>
    </WaitingForPage>
  );
}
