"use client";

import { useRef, type ReactNode } from "react";

import { useBentoMotion } from "@/hooks/use-bento-motion";

export function BentoGrid({ className = "", children }: { className?: string; children: ReactNode }) {
  const gridRef = useRef<HTMLDivElement>(null);
  useBentoMotion(gridRef);
  return (
    <div ref={gridRef} className={`card-grid bento-section ${className}`.trim()}>
      {children}
    </div>
  );
}
