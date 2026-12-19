"use client";

import { useState, type CSSProperties } from "react";
import { ChevronDown } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LIFECYCLE_STAGE_SHORT_RULE, type LifecycleStage } from "@/lib/crm/lifecycle-stage";
import {
    lifecycleStageOf,
    type LifecyclePart,
    type LifecyclePartKey,
    type LifecycleShade,
    type LifecycleStageSummary,
    type LifecycleSummary,
} from "@/lib/crm/lifecycle-summary";
import { cn } from "@/lib/utils";
import { UNDATED_TITLE } from "./lifecycle-stage-badge";
import { stackedPartStyle } from "./stacked-bar";

const HUE: Record<LifecycleStage, string> = { lead: "lead", new: "new", loyal: "loyal", at_risk: "risk", lost: "lost" };

export const LIFECYCLE_PALETTE_CLASS =
    "[--lc-lead-3:#9b9a96] [--lc-new-1:#86b6ef] [--lc-new-2:#3987e5] [--lc-new-3:#1c5cab] " +
    "[--lc-loyal-1:#10b981] [--lc-loyal-3:#047857] [--lc-risk-1:#eda100] [--lc-risk-3:#a35c00] [--lc-lost-3:#e34948] " +
    "dark:[--lc-lead-3:#6b6a66] dark:[--lc-new-1:#184f95] dark:[--lc-new-2:#2a78d6] dark:[--lc-new-3:#6da7ec] " +
    "dark:[--lc-loyal-1:#047857] dark:[--lc-loyal-3:#34d399] dark:[--lc-risk-1:#a16207] dark:[--lc-risk-3:#fbbf24] dark:[--lc-lost-3:#e66767]";

const colour = (stage: LifecycleStage, shade: LifecycleShade) => `var(--lc-${HUE[stage]}-${shade})`;

function fill(stage: LifecycleStage, shade: LifecycleShade, hatched: boolean): CSSProperties {
    const c = colour(stage, shade);
    return hatched
        ? { background: `repeating-linear-gradient(135deg, ${c} 0 2px, color-mix(in oklab, ${c} 30%, transparent) 2px 5px)` }
        : { background: c };
}

export interface LifecycleBarPart {
    key: LifecyclePartKey | "track";
    shade: LifecycleShade;
    hatched: boolean;
    from: number;
    to: number;
}

export function lifecycleBarParts(stage: Pick<LifecycleStageSummary, "parts" | "customers">, total: number): LifecycleBarPart[] {
    if (total <= 0) return [{ key: "track", shade: 1, hatched: false, from: 0, to: 1 }];
    const out: LifecycleBarPart[] = [];
    let at = 0;
    const push = (key: LifecycleBarPart["key"], shade: LifecycleShade, hatched: boolean, value: number) => {
        if (value <= 0) return;
        out.push({ key, shade, hatched, from: at / total, to: (at + value) / total });
        at += value;
    };
    for (const p of stage.parts) {
        push(p.key, p.shade, false, p.customers - p.undated);
        push(p.key, p.shade, true, p.undated);
    }
    push("track", 1, false, total - stage.customers);
    return out;
}

const n = (v: number) => v.toLocaleString("en-SG");

function namedParts(row: LifecycleStageSummary): LifecyclePart[] {
    return row.parts.length > 1 ? row.parts.filter((p) => p.customers > 0) : [];
}

function undatedWithin(row: LifecycleStageSummary): number {
    return row.parts.filter((p) => !p.undatedPart).reduce((t, p) => t + p.undated, 0);
}

export function lifecycleRowSummary(row: LifecycleStageSummary): string {
    const parts = namedParts(row).map((p) => `${p.label} ${n(p.customers)}`);
    const within = undatedWithin(row);
    return (
        `${row.label}: ${n(row.customers)} customer${row.customers === 1 ? "" : "s"}, ${row.share} of all.` +
        (parts.length ? ` ${parts.join(", ")}.` : "") +
        (within > 0 ? ` ${n(within)} with no dates yet.` : "")
    );
}

function Swatch({ stage, shade, hatched }: { stage: LifecycleStage; shade: LifecycleShade; hatched: boolean }) {
    return <span className="inline-block size-2.5 shrink-0 rounded-[2px]" style={fill(stage, shade, hatched)} aria-hidden />;
}

function LifecycleBar({ row, total }: { row: LifecycleStageSummary; total: number }) {
    const parts = lifecycleBarParts(row, total);
    const lastData = parts.filter((p) => p.key !== "track").length - 1;
    const named = namedParts(row);
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <div className="relative h-5 w-full rounded-[4px]" aria-hidden>
                    {parts.map((p, i) => (
                        <span
                            key={`${p.key}-${p.hatched}`}
                            data-part={p.key}
                            data-hatched={p.hatched || undefined}
                            className={cn(
                                "absolute inset-y-0",
                                p.key === "track" && "bg-muted",
                                (i === lastData || p.key === "track") && "rounded-r-[4px]",
                                p.key === "track" && i === 0 && "rounded-l-[4px]",
                            )}
                            style={{
                                ...stackedPartStyle(p, i, i === parts.length - 1),
                                ...(p.key === "track" ? {} : fill(row.stage, p.shade, p.hatched)),
                            }}
                        />
                    ))}
                </div>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-80 space-y-1 text-left leading-relaxed">
                <p className="font-medium">
                    {row.label}: {n(row.customers)} customer{row.customers === 1 ? "" : "s"}, {row.share} of all
                </p>
                <p>{row.rule}.</p>
                {named.length ? (
                    <ul className="space-y-0.5">
                        {named.map((p) => (
                            <li key={p.key}>
                                <span className="font-medium">
                                    {p.label} {n(p.customers)}
                                </span>
                                : {p.means}
                                {p.undated > 0 && !p.undatedPart ? `; ${n(p.undated)} with no dates yet` : ""}.
                            </li>
                        ))}
                    </ul>
                ) : null}
                {row.undated > 0 ? <p>No dates yet: {UNDATED_TITLE}</p> : null}
            </TooltipContent>
        </Tooltip>
    );
}

function PartsLegend({ row }: { row: LifecycleStageSummary }) {
    const named = namedParts(row);
    const within = undatedWithin(row);
    if (!named.length && !within) return null;
    return (
        <ul className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
            {named.map((p) => (
                <li key={p.key} className="inline-flex items-center gap-1.5">
                    <Swatch stage={row.stage} shade={p.shade} hatched={Boolean(p.undatedPart)} />
                    {p.label} {n(p.customers)}
                </li>
            ))}
            {within > 0 ? (
                <li className="inline-flex items-center gap-1.5">
                    <Swatch stage={row.stage} shade={3} hatched />
                    {n(within)} with no dates yet
                </li>
            ) : null}
        </ul>
    );
}

const ROW_GRID =
    "grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 " +
    "@4xl:grid-cols-[15rem_minmax(0,1fr)_5.5rem_4rem] @4xl:items-start @4xl:gap-x-5 @4xl:gap-y-0";

function rowHint(active: boolean, inPlace: boolean): string {
    if (!inPlace) return "Open them in Customers.";
    return active ? "Showing them in the list; choose again to show everyone." : "Show them in the list.";
}

export function LifecycleChart({
    summary,
    activeStage = null,
    stageHref,
    onChooseStage,
}: {
    summary: LifecycleSummary;
    activeStage?: LifecycleStage | null;
    stageHref: ((stage: LifecycleStage) => string) | null;
    onChooseStage?: (stage: LifecycleStage) => void;
}) {
    const anyUndated = summary.stages.some((s) => s.undated > 0);
    return (
        <div className={cn("@container", LIFECYCLE_PALETTE_CLASS)}>
            <div className={cn(ROW_GRID, "hidden px-2 pb-1.5 text-xs text-muted-foreground @4xl:grid")} aria-hidden>
                <span>Stage</span>
                <span>Share of all customers</span>
                <span className="text-right">Customers</span>
                <span className="text-right">Of all</span>
            </div>
            <ol className="-mx-2 space-y-0.5" aria-label="Customer lifecycle">
                {summary.stages.map((row) => {
                    const active = activeStage === row.stage;
                    const cells = (
                        <>
                            <div className="col-start-1 row-start-1 min-w-0">
                                <p className="flex items-center gap-2 text-sm font-medium leading-tight">
                                    <span
                                        className="size-2.5 shrink-0 rounded-full"
                                        style={{ background: colour(row.stage, 3) }}
                                        aria-hidden
                                    />
                                    {row.label}
                                </p>
                                <p className="mt-0.5 pl-[18px] text-xs text-muted-foreground" title={`${row.rule}.`}>
                                    {LIFECYCLE_STAGE_SHORT_RULE[row.stage]}
                                </p>
                            </div>
                            <div className="col-span-2 row-start-2 @4xl:col-span-1 @4xl:col-start-2 @4xl:row-start-1">
                                <LifecycleBar row={row} total={summary.total} />
                                <PartsLegend row={row} />
                            </div>
                            <p className="col-start-2 row-start-1 text-right text-sm font-semibold leading-tight tabular-nums @4xl:col-start-3">
                                {n(row.customers)}
                                <span className="ml-1.5 text-xs font-normal text-muted-foreground @4xl:hidden">{row.share}</span>
                            </p>
                            <p className="hidden text-right text-sm leading-tight tabular-nums @4xl:col-start-4 @4xl:row-start-1 @4xl:block">
                                {row.share}
                            </p>
                        </>
                    );
                    return (
                        <li key={row.stage} data-stage={row.stage}>
                            {stageHref ? (
                                <a
                                    href={stageHref(row.stage)}
                                    onClick={
                                        onChooseStage
                                            ? (e) => {
                                                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                                                  e.preventDefault();
                                                  onChooseStage(row.stage);
                                              }
                                            : undefined
                                    }
                                    aria-label={`${lifecycleRowSummary(row)} ${rowHint(active, Boolean(onChooseStage))}`}
                                    aria-current={active ? "true" : undefined}
                                    className={cn(
                                        ROW_GRID,
                                        "rounded-md px-2 py-2 outline-none transition-colors hover:bg-muted/60 active:bg-press focus-visible:ring-2 focus-visible:ring-ring",
                                        active && "bg-muted ring-1 ring-border",
                                    )}
                                >
                                    {cells}
                                </a>
                            ) : (
                                <div className={cn(ROW_GRID, "px-2 py-2")}>{cells}</div>
                            )}
                        </li>
                    );
                })}
            </ol>
            {anyUndated ? (
                <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
                    <span className="mt-0.5 inline-block size-2.5 shrink-0 rounded-[2px]" style={fill("lead", 3, true)} aria-hidden />
                    <span>
                        Hatched: no dates yet. {UNDATED_TITLE} Until then they can&apos;t be At risk.
                    </span>
                </p>
            ) : null}
        </div>
    );
}

export function LifecycleCard({
    summary,
    activeStage,
    stageHref,
    onChooseStage,
}: {
    summary: LifecycleSummary;
    activeStage: LifecycleStage | null;
    stageHref: (stage: LifecycleStage) => string;
    onChooseStage: (stage: LifecycleStage) => void;
}) {
    const [open, setOpen] = useState(false);
    if (summary.total < 1) return null;
    const loyal = lifecycleStageOf(summary, "loyal");
    return (
        <Card className={cn("max-md:gap-1", !open && "gap-1")}>
            <CardHeader className={cn("pb-3 max-md:pb-0", !open && "pb-0")}>
                <CardTitle className="text-base flex items-center gap-1.5">
                    Customer lifecycle
                    <InfoTip label="About the customer lifecycle">
                        <p>
                            Every customer is in one stage, read from their purchases, their attended re-adjustment
                            bookings and their email consent, and nothing else. It is checked in order: Lost, Lead, At
                            risk, Loyal, New.
                        </p>
                        <p>
                            Each bar is the stage&apos;s share of all customers, split by where they are within it.
                            Customers move both ways: an At risk customer who buys again is Loyal again.
                        </p>
                        <p>Choose a stage to list its customers below; the count is what the list shows.</p>
                    </InfoTip>
                </CardTitle>
                <CardDescription className={cn("max-md:hidden", !open && "hidden")}>
                    {`Where each of your ${n(summary.total)} customers is now. Choose a stage to list them.`}
                </CardDescription>
            </CardHeader>
            <CardContent className="max-md:space-y-0">
                <button
                    type="button"
                    onClick={() => setOpen((o) => !o)}
                    aria-expanded={open}
                    className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center justify-between gap-2 rounded-md px-2 text-left text-sm outline-none transition-colors hover:bg-muted/60 active:bg-press focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <span className="min-w-0">
                        <span className="font-semibold tabular-nums">{n(summary.total)}</span>
                        {" customers, "}
                        <span className="font-semibold tabular-nums">{`${n(loyal.customers)} (${loyal.share})`}</span>
                        {" Loyal"}
                    </span>
                    <ChevronDown
                        className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
                        aria-hidden
                    />
                </button>
                <div className={cn("pt-2 max-md:pb-3", !open && "hidden")}>
                    <LifecycleChart
                        summary={summary}
                        activeStage={activeStage}
                        stageHref={stageHref}
                        onChooseStage={onChooseStage}
                    />
                </div>
            </CardContent>
        </Card>
    );
}
