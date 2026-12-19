"use client";

import { useEffect } from "react";

function tabStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readSessionMarker(name: string): string | null {
  try {
    return tabStore()?.getItem(name) ?? null;
  } catch {
    return null;
  }
}

export function useSessionMarker(name: string, value: string | null) {
  useEffect(() => {
    if (value === null) return;
    const store = tabStore();
    try {
      store?.setItem(name, value);
    } catch {}
    return () => {
      try {
        if (store?.getItem(name) === value) store.removeItem(name);
      } catch {}
    };
  }, [name, value]);
}
