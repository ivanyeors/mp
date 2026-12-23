"use client";

import { useEffect, useState } from "react";
import type { PersistentLoad } from "@/lib/persistent-load";
import { warmUp } from "@/lib/warm-up";

export function useLazyPart<T>(load: PersistentLoad<T>, neededNow: boolean, askAgainWhen?: unknown): T | null {
  const [part, setPart] = useState<{ value: T } | null>(null);
  useEffect(() => {
    if (part) return;
    let live = true;
    const loadPart = () =>
      load().then((value) => {
        if (live) setPart({ value });
      });
    if (neededNow) void loadPart();
    else warmUp(loadPart);
    return () => {
      live = false;
    };
  }, [load, neededNow, askAgainWhen, part]);
  return part ? part.value : null;
}
