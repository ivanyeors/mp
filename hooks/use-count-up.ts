"use client";

import { useEffect, useState } from "react";

export function useCountUp(target: number, ms: number, animate: boolean): number {
  const [shown, setShown] = useState({ target, value: animate ? 0 : target });
  useEffect(() => {
    if (!animate) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      setShown({ target, value: Math.round(target * (1 - (1 - k) ** 3)) });
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, ms, animate]);
  if (!animate || shown.target !== target) return animate ? 0 : target;
  return shown.value;
}
