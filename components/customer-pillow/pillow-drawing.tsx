"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { XrayPackList } from "@/components/spatial/xray-pack-list";
import { useItemMaps, usePillowFit } from "@/components/spatial/use-pillow-fit";
import type { ColorOverrideRow } from "@/lib/spatial-fillings/color-overrides";
import { softBodyFromPayload } from "@/lib/spatial-fillings/soft-body-settings";
import type { PillowPlacement } from "@/lib/spatial-fillings/core";
import type { DimensionOverridesPayload } from "@/lib/spatial-fillings/dimension-overrides";
import { pieceLabel } from "@/lib/spatial-fillings/filling-groups";
import type { FillingMixItem } from "@/lib/results/admin/filling-mix";

const XrayEditor = dynamic(() => import("@/components/spatial/xray-editor").then((m) => m.XrayEditor), {
    ssr: false,
    loading: () => <Skeleton className="aspect-[664/374] w-full rounded-lg" />,
});
const XrayCrossSectionStrip = dynamic(
    () => import("@/components/spatial/xray-cross-section-strip").then((m) => m.XrayCrossSectionStrip),
    { ssr: false, loading: () => <Skeleton className="h-40 w-full rounded-lg" /> },
);

export function PillowXray({
    placements,
    items,
    size,
    colorOverrides,
    dimensionOverrides,
    crossSections = true,
}: {
    placements: PillowPlacement[];
    items: FillingMixItem[];
    size: string | null;
    colorOverrides: ColorOverrideRow[];
    dimensionOverrides: DimensionOverridesPayload | undefined;
    crossSections?: boolean;
}) {
    const fit = usePillowFit(placements, size, items, dimensionOverrides);
    const { itemSubtypes, itemSizes, itemDims } = useItemMaps(items, dimensionOverrides);
    const softBody = useMemo(() => softBodyFromPayload(dimensionOverrides), [dimensionOverrides]);
    return (
        <div className="mx-auto w-full max-w-[52rem] space-y-3">
            <XrayEditor
                placements={placements}
                items={items}
                pillowSize={size}
                colorOverrides={colorOverrides}
                dimensionOverrides={dimensionOverrides}
                fit={fit}
            />
            {crossSections && placements.length > 0 && (
                <XrayCrossSectionStrip
                    fit={fit}
                    itemSubtypes={itemSubtypes}
                    itemSizes={itemSizes}
                    itemDims={itemDims}
                    colorOverrides={colorOverrides}
                    softBody={softBody}
                />
            )}
        </div>
    );
}

export function PillowContents({
    label,
    placements,
    items,
    forStaff = false,
}: {
    label: string;
    placements: PillowPlacement[];
    items: FillingMixItem[];
    forStaff?: boolean;
}) {
    const pieces = placements.length;
    const named = useMemo(() => items.map((i) => ({ ...i, label: pieceLabel(i) })), [items]);
    return (
        <Collapsible className="rounded-md border">
            <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-medium transition-colors hover:bg-muted/50 max-md:min-h-11 [&[data-state=open]>svg]:rotate-180">
                <span>
                    {label}
                    <span className="ml-2 text-xs font-normal text-muted-foreground tabular-nums">
                        {pieces} piece{pieces === 1 ? "" : "s"}
                    </span>
                </span>
                <ChevronDown className="size-4 transition-transform" aria-hidden />
            </CollapsibleTrigger>
            <CollapsibleContent className="border-t">
                <XrayPackList placements={placements} items={named} markNotChosen={forStaff} />
            </CollapsibleContent>
        </Collapsible>
    );
}
