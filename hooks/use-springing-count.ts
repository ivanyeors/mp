"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BADGE_SPRING, springScale } from "@/components/ui/spring-motion";

export function useSpringingCount<T extends HTMLElement>(count: number) {
  const [shown, setShown] = useState(count);
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    if (shown > 0 && ref.current) springScale(ref.current, 0, 1, BADGE_SPRING);
  }, [shown]);

  useEffect(() => {
    if (count === shown) return;
    const leaving = shown > 0 && ref.current ? springScale(ref.current, 1, 0, BADGE_SPRING) : null;
    let live = true;
    const swap = () => {
      if (live) setShown(count);
    };
    if (leaving) leaving.finished.then(swap, () => undefined);
    else queueMicrotask(swap);
    return () => {
      live = false;
    };
  }, [count, shown]);

  return { shown, ref };
}
