import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Coins, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function Tile({ name, className, children, ...rest }: { name: string } & ComponentProps<"section">) {
  return (
    <section data-tile={name} className={cn("min-w-0 rounded-2xl border bg-card p-5 text-card-foreground sm:p-6", className)} {...rest}>
      {children}
    </section>
  );
}

export function TileHeading({
  icon: Icon,
  children,
  aside,
  id,
}: {
  icon: LucideIcon;
  children: ReactNode;
  aside?: ReactNode;
  id?: string;
}) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-3">
      <h2 id={id} className="flex min-w-0 items-start gap-2 text-sm font-medium">
        <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0">{children}</span>
      </h2>
      {aside}
    </div>
  );
}

export function PointsBadge({ points, suffix, className }: { points: number; suffix?: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full bg-blue-500/10 px-2 py-0.5 text-xs font-medium tabular-nums text-blue-700 dark:text-blue-300",
        className,
      )}
    >
      <Coins className="size-3" aria-hidden="true" />
      <span>
        +{points.toLocaleString("en-SG")}
        <span className="sr-only"> points</span>
        {suffix ? ` ${suffix}` : null}
      </span>
    </span>
  );
}

export function TileLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cn("inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-ink md:min-h-8", className)}
    >
      {children}
      <ChevronRight className="size-4 text-[var(--brand-ink)]" aria-hidden="true" />
    </Link>
  );
}
