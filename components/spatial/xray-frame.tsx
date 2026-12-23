"use client";

import type { CSSProperties, ReactNode } from "react";

import { XRAY_VIEW } from "./xray-assets";
import { cn } from "@/lib/utils";

export function XrayFrame({
  phoneHint = false,
  className,
  boxClassName,
  style,
  children,
}: {
  phoneHint?: boolean;
  className?: string;
  boxClassName?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div className={cn("w-full", className)}>
      <div
        className={cn("peer/xray relative w-full", boxClassName)}
        style={{ aspectRatio: `${XRAY_VIEW.width} / ${XRAY_VIEW.height}`, ...style }}
      >
        {children}
      </div>
      {phoneHint && (
        <p
          className="pointer-events-none text-center text-[11px] leading-4 text-muted-foreground peer-has-[[data-xray-dive]]/xray:invisible md:hidden"
          aria-hidden
          data-xray-phone-hint
        >
          Tap a section to edit · drag a pouch to move it, slowly to place it exactly, or off the x-ray to remove it
        </p>
      )}
    </div>
  );
}
