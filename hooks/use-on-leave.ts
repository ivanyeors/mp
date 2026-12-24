"use client";

import { useEffect, useEffectEvent, useRef } from "react";

const UNMOUNT_SETTLE_MS = 150;

export function useOnLeave(onLeave: () => void) {
  const leave = useEffectEvent(onLeave);
  const unmounting = useRef<number | null>(null);

  useEffect(() => {
    if (unmounting.current !== null) {
      window.clearTimeout(unmounting.current);
      unmounting.current = null;
    }
    const onPageHide = () => leave();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      unmounting.current = window.setTimeout(() => leave(), UNMOUNT_SETTLE_MS);
    };
  }, []);
}
