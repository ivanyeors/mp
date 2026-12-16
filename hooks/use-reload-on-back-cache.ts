"use client";

import { useEffect } from "react";

const reloadPage = () => window.location.reload();

export function useReloadOnBackCache(reload: () => void = reloadPage) {
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [reload]);
}
