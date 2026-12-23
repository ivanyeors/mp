"use client";

import { useEffect, useState } from "react";
import { warmUp } from "@/lib/warm-up";

export function useLazyPart<T>(load: () => Promise<T>, neededNow: boolean): T | null {
  const [part, setPart] = useState<{ value: T } | null>(null);
  useEffect(() => {
    if (part) return;
    let live = true;
    const loadPart = () =>
      load().then((value) => {
        if (live) setPart({ value });
      });
    if (neededNow) void loadPart().catch(() => undefined);
    else warmUp(loadPart);
    return () => {
      live = false;
    };
  }, [load, neededNow, part]);
  return part ? part.value : null;
}
