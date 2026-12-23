"use client";

import { useEffect } from "react";

const IDLE_WITHIN_MS = 2000;

export function useAfterPageLoad(work: () => void) {
  useEffect(() => {
    let idle: number | undefined;
    const queue = () => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(work, { timeout: IDLE_WITHIN_MS });
      else idle = window.setTimeout(work, IDLE_WITHIN_MS);
    };
    if (document.readyState === "complete") queue();
    else window.addEventListener("load", queue, { once: true });
    return () => {
      window.removeEventListener("load", queue);
      if (idle === undefined) return;
      if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, [work]);
}
