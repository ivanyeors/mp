"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BADGE_SPRING, currentScale, springScale } from "@/components/ui/spring-motion";

export function useSpringingCount<T extends HTMLElement>(count: number) {
  const [shown, setShown] = useState(count);
  const ref = useRef<T>(null);
  const leavingRef = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    if (shown > 0 && ref.current) springScale(ref.current, 0, 1, BADGE_SPRING);
  }, [shown]);

  useEffect(() => {
    const el = ref.current;
    if (count === shown) {
      const cameBackWhileLeaving = leavingRef.current;
      if (!cameBackWhileLeaving) return;
      leavingRef.current = null;
      if (el) springScale(el, currentScale(el), 1, BADGE_SPRING);
      cameBackWhileLeaving.cancel();
      return;
    }
    if (!leavingRef.current && shown > 0 && el) {
      leavingRef.current = springScale(el, currentScale(el), 0, BADGE_SPRING);
    }
    let live = true;
    const swap = () => {
      if (!live) return;
      leavingRef.current = null;
      setShown(count);
    };
    if (leavingRef.current) leavingRef.current.finished.then(swap, () => undefined);
    else queueMicrotask(swap);
    return () => {
      live = false;
    };
  }, [count, shown]);

  return { shown, ref };
}
