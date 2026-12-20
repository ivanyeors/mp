import Link from "next/link";
import { Coins, X } from "lucide-react";
import { AvatarMenu, type AvatarMenuLinks } from "./avatar-menu";

export type AnchorChip = { id: string; label: string };

export function TopBar({
  chips,
  pointsTotal,
  initials,
  name,
  links,
}: {
  chips: AnchorChip[];
  pointsTotal: number | null;
  initials: string;
  name: string;
  links: AvatarMenuLinks & { home: string; shop: string };
}) {
  return (
    <header data-section="top-bar" className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto grid max-w-[80rem] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 pt-2 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:py-3">
        <Link href={links.home} className="flex min-h-11 min-w-0 flex-col justify-center justify-self-start leading-tight lg:flex-row lg:items-center lg:gap-2">
          <span className="text-lg font-semibold tracking-tight">Mpillow</span>
          <span className="truncate text-xs text-muted-foreground lg:text-sm">
            <span className="hidden lg:inline" aria-hidden="true">
              {"· "}
            </span>
            Your account
          </span>
        </Link>
        <div className="flex items-center justify-end gap-2 lg:col-start-3 lg:row-start-1">
          {pointsTotal === null ? null : (
            <a
              href="#points"
              data-section="points-pill"
              className="badge-brand inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold tabular-nums md:min-h-9"
            >
              <Coins className="size-4" aria-hidden="true" />
              {pointsTotal.toLocaleString("en-SG")}
              <span className="max-sm:sr-only"> points</span>
            </a>
          )}
          <AvatarMenu initials={initials} name={name} links={links} />
          <Link
            href={links.shop}
            aria-label="Back to the shop"
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground md:size-9"
          >
            <X className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <nav
          aria-label="On this page"
          className="relative col-span-2 -mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:mx-0 lg:overflow-visible lg:px-0 lg:pb-0"
        >
          <ul className="flex w-max gap-2 lg:gap-0.5 lg:rounded-full lg:border lg:p-1">
            {chips.map((chip) => (
              <li key={chip.id}>
                <a
                  href={`#${chip.id}`}
                  className="flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-sm text-muted-foreground hover:bg-muted hover:text-foreground lg:min-h-8 lg:border-0 lg:px-3"
                >
                  {chip.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
