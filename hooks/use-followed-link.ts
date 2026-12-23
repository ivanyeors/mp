"use client";

import { useEffect, useState } from "react";

function followedLink(event: MouseEvent): string | null {
  const target = event.target;
  if (!event.defaultPrevented || !(target instanceof Element) || target.closest("button")) return null;
  const link = target.closest<HTMLAnchorElement>("a[href]");
  return link && link.origin === location.origin ? link.pathname : null;
}

export function useFollowedLink(pathname: string | null, afterMs: number): string | null {
  const [waitingFor, setWaitingFor] = useState<string | null>(null);

  useEffect(() => {
    let timer = 0;
    const start = (to: string | null) => {
      window.clearTimeout(timer);
      setWaitingFor(null);
      if (to && to !== location.pathname) timer = window.setTimeout(() => setWaitingFor(to), afterMs);
    };
    const onClick = (event: MouseEvent) => start(followedLink(event));
    const onBack = () => start(null);
    document.addEventListener("click", onClick);
    window.addEventListener("popstate", onBack);
    return () => {
      start(null);
      document.removeEventListener("click", onClick);
      window.removeEventListener("popstate", onBack);
    };
  }, [pathname, afterMs]);

  return waitingFor === pathname ? null : waitingFor;
}
