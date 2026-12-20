"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
    LIFECYCLE_STAGES,
    LIFECYCLE_STAGE_LABEL,
    LIFECYCLE_STAGE_SHORT_RULE,
    type LifecycleStage,
} from "@/lib/crm/lifecycle-stage";
import { lifecycleStageOf, type LifecycleSummary } from "@/lib/crm/lifecycle-summary";
import { cn } from "@/lib/utils";
import { STAGE_DOT } from "./lifecycle-stage-badge";
import { plainClick } from "./segments-row";

const showInRow = (chip: HTMLAnchorElement | null) => {
    const row = chip?.parentElement;
    if (!chip || !row || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
};

function StageChip({
    id,
    href,
    active,
    title,
    count,
    onChoose,
    children,
}: {
    id: LifecycleStage | "all";
    href: string;
    active: boolean;
    title?: string;
    count: number | null;
    onChoose: () => void;
    children: ReactNode;
}) {
    return (
        <a
            ref={active ? showInRow : undefined}
            href={href}
            data-stage={id}
            aria-current={active ? "true" : undefined}
            title={title}
            onClick={(e) => {
                if (!plainClick(e)) return;
                e.preventDefault();
                onChoose();
            }}
            className={cn(
                "inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm outline-none transition-colors active:bg-press focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11",
                active ? "border-primary bg-primary/10 font-medium" : "bg-background hover:bg-muted",
            )}
        >
            {children}
            {count === null ? (
                <>
                    <span className="text-muted-foreground" aria-hidden>
                        —
                    </span>
                    <span className="sr-only">count unavailable</span>
                </>
            ) : (
                <span className="tabular-nums text-muted-foreground">{count.toLocaleString("en-SG")}</span>
            )}
        </a>
    );
}

export function StageChips({
    summary,
    activeStage,
    allActive,
    allHref,
    stageHref,
    onChooseStage,
    onChooseAll,
    retentionHref,
}: {
    summary: LifecycleSummary | null;
    activeStage: LifecycleStage | null;
    allActive: boolean;
    allHref: string;
    stageHref: (stage: LifecycleStage) => string;
    onChooseStage: (stage: LifecycleStage) => void;
    onChooseAll: () => void;
    retentionHref?: string;
}) {
    if (summary?.total === 0) return null;
    return (
        <section
            aria-label="Lifecycle stages"
            className="relative flex items-center gap-2 max-md:-mx-3 max-md:w-[calc(100%+1.5rem)] max-md:overflow-x-auto max-md:px-3 max-md:py-0.5 md:flex-wrap"
        >
            <StageChip id="all" href={allHref} active={allActive} count={summary?.total ?? null} onChoose={onChooseAll}>
                All
            </StageChip>
            {LIFECYCLE_STAGES.map((stage) => (
                <StageChip
                    key={stage}
                    id={stage}
                    href={stageHref(stage)}
                    active={activeStage === stage}
                    title={LIFECYCLE_STAGE_SHORT_RULE[stage]}
                    count={summary ? lifecycleStageOf(summary, stage).customers : null}
                    onChoose={() => onChooseStage(stage)}
                >
                    <span className={cn("size-2 shrink-0 rounded-full", STAGE_DOT[stage])} aria-hidden />
                    {LIFECYCLE_STAGE_LABEL[stage]}
                </StageChip>
            ))}
            {retentionHref ? (
                <Link
                    href={retentionHref}
                    className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md px-1 text-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11 md:ml-auto"
                >
                    Lifecycle and retention
                    <ArrowRight className="size-3.5" aria-hidden />
                </Link>
            ) : null}
        </section>
    );
}
