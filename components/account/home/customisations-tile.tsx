import Link from "next/link";
import { ArrowRight, Check, ClipboardList, SlidersHorizontal, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dayLabel } from "@/lib/account-home/dates";
import type { HomeCustomisations } from "@/lib/account-home/tiles";
import { Tile, TileHeading, TileLink } from "./tile";

export function CustomisationsTile({
  customisations,
  links,
}: {
  customisations: HomeCustomisations;
  links: { results: string; result: (id: string) => string; design: string };
}) {
  return (
    <Tile name="customisations" className="flex flex-col gap-3">
      <TileHeading icon={ClipboardList} aside={<TileLink href={links.results}>All results</TileLink>}>
        Your customisations
      </TileHeading>
      {customisations.results.length ? (
        <ul className="divide-y">
          {customisations.results.map((r) => {
            const Icon = r.draft ? SlidersHorizontal : Check;
            return (
              <li key={r.id} data-result={r.id} className="flex items-center gap-3 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border" aria-hidden="true">
                  <Icon className="size-4 text-muted-foreground" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{r.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {[r.state, r.forWhom, `saved ${dayLabel(r.createdAt)}`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {r.hasStatusPage ? (
                  <Button asChild variant="outline" size="sm" className="shrink-0 rounded-full">
                    <Link href={links.result(r.id)} aria-label={`View ${r.title}`}>
                      View
                    </Link>
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing designed yet.</p>
      )}
      <Link
        href={links.design}
        className="mt-auto flex min-h-11 items-center gap-3 rounded-xl border border-dashed p-3 transition-colors hover:bg-muted/50"
      >
        <span className="badge-brand flex size-10 shrink-0 items-center justify-center rounded-lg" aria-hidden="true">
          <Sparkles className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">Design another pillow or bolster</span>
          <span className="block text-sm text-muted-foreground">Try mixes online, save a draft, finish it any time.</span>
        </span>
        <ArrowRight className="size-4 shrink-0 text-[var(--brand-ink)]" aria-hidden="true" />
      </Link>
    </Tile>
  );
}
