"use client";

import { useSpringingCount } from "@/hooks/use-springing-count";

export function CartBadge({ count, className }: { count: number; className: string }) {
  const { shown, ref } = useSpringingCount<HTMLSpanElement>(count);
  if (shown <= 0) return null;
  return (
    <span key={shown} ref={ref} className={className}>
      {shown > 99 ? "99+" : shown}
    </span>
  );
}
