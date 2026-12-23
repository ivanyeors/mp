"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";

import { useMediaQuery } from "@/hooks/use-media-query";
import { useNearScreen } from "@/hooks/use-near-screen";

export function BentoGrid({ className = "", children }: { className?: string; children: ReactNode }) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const wide = useMediaQuery("(min-width: 769px)");
  useNearScreen(gridRef, useCallback(() => setNear(true), []));

  const attach = useCallback(
    (grid: HTMLDivElement) => {
      gridRef.current = grid;
      let left = false;
      let detach: (() => void) | undefined;
      if (near && wide) {
        import("./bento-motion").then(
          ({ attachBentoMotion }) => {
            if (!left) detach = attachBentoMotion(grid);
          },
          () => undefined,
        );
      }
      return () => {
        left = true;
        detach?.();
        gridRef.current = null;
      };
    },
    [near, wide],
  );

  return (
    <div ref={attach} className={`card-grid bento-section ${className}`.trim()}>
      {children}
    </div>
  );
}
