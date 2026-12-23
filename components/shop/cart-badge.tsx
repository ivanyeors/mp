"use client";

import { springToCount } from "@/components/ui/spring-motion";

export function CartBadge({ count, className }: { count: number; className: string }) {
  return (
    <span
      ref={(el) => {
        if (el) springToCount(el, count);
      }}
      className={className}
      style={{ display: "none" }}
    />
  );
}
