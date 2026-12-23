"use client";

import * as React from "react";

import { useMediaQuery } from "@/hooks/use-media-query";
import { useNearScreen } from "@/hooks/use-near-screen";

export function useBentoMotion(gridRef: React.RefObject<HTMLElement | null>) {
  const [near, setNear] = React.useState(false);
  const wide = useMediaQuery("(min-width: 769px)");
  const onNear = React.useCallback(() => setNear(true), []);
  useNearScreen(gridRef, onNear);

  React.useEffect(() => {
    if (!near || !wide) return;
    let left = false;
    let detach: (() => void) | undefined;
    import("@/components/effects/bento-motion").then(
      ({ attachBentoMotion }) => {
        if (!left && gridRef.current) detach = attachBentoMotion(gridRef.current);
      },
      () => undefined,
    );
    return () => {
      left = true;
      detach?.();
    };
  }, [near, wide, gridRef]);
}
