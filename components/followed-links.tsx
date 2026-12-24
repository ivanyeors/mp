"use client";

import { createContext, useCallback, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

import { stripLocale } from "@/lib/i18n/routing";
import { followedLink, notFoundIsShown, pageIsOpen, wentBack } from "@/lib/routing/failed-page";
import { linkFollowedInTab } from "@/lib/routing/followed-link";

const WAITING_AFTER_MS = 100;

const inAdminPanel = (pathname: string) => /^\/settings(\/|$)/.test(stripLocale(pathname));

let historyMoves = 0;

export const WaitingForPage = createContext<string | null>(null);

const loadDocument = () => window.location.reload();

export function FollowedLinks({ children, loadAgain = loadDocument }: { children: ReactNode; loadAgain?: () => void }) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const heardBeforeNextRemovesThePage = useCallback(
    (changed: () => void) => {
      pageIsOpen();
      const onMove = () => {
        historyMoves += 1;
        changed();
        void wentBack({ refresh: router.refresh, loadAgain });
      };
      window.addEventListener("popstate", onMove);
      return () => window.removeEventListener("popstate", onMove);
    },
    [router, loadAgain],
  );
  const moves = useSyncExternalStore(heardBeforeNextRemovesThePage, () => historyMoves, () => 0);
  const place = `${moves} ${pathname}`;
  const [waiting, setWaiting] = useState<{ place: string; to: string | null }>({ place, to: null });
  if (waiting.place !== place) setWaiting({ place, to: null });
  const timer = useRef(0);

  const leavesAdminPanel = (link: HTMLAnchorElement) => inAdminPanel(pathname) && !inAdminPanel(link.pathname);

  const beforeFollowing = (event: MouseEvent) => {
    const link = linkFollowedInTab(event.nativeEvent);
    if (!link) return;
    if (leavesAdminPanel(link) && !notFoundIsShown()) router.refresh();
  };

  const afterFollowing = (event: MouseEvent) => {
    window.clearTimeout(timer.current);
    if (waiting.to) setWaiting({ place, to: null });
    const link = linkFollowedInTab(event.nativeEvent);
    if (!link || !event.defaultPrevented) return;
    void followedLink(link, { refresh: router.refresh, loadAgain }, leavesAdminPanel(link) && notFoundIsShown());
    if ((event.target as Element).closest("button") || link.pathname === pathname) return;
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
