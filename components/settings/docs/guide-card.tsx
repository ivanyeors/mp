"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { DismissableLayer } from "radix-ui/internal";
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, GripHorizontal, List, Loader2, Minus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShotFigure } from "@/components/settings/docs/shot-figure";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import {
    closeGuideCard,
    goToGuideStep,
    guideCardServerSnapshot,
    guideCardSnapshot,
    moveGuideCard,
    openGuideTask,
    setGuideCardMinimised,
    showGuideTasks,
    subscribeGuideCard,
    type GuideCardState,
} from "@/lib/admin-docs/card-store";
import type { CardGuide, CardTask } from "@/lib/admin-docs/registry";
import { cardGuideHref, DOCS_HREF, guideHref } from "@/lib/admin-docs/slug";
import { cn } from "@/lib/utils";

const SIDE = "0.75rem";
const FLOOR =
    "calc(max(var(--safe-bottom), var(--app-dock-clearance), var(--mobile-bottom-bar-height, 0px)) + var(--analytics-notice-clearance, 0px) + 0.75rem)";
const DRAG_THRESHOLD = 4;

const rightAt = (x: number | null) => (x === null ? SIDE : `clamp(${SIDE}, ${x}px, calc(100vw - ${SIDE} - 8rem))`);
const bottomAt = (y: number | null) => (y === null ? FLOOR : `clamp(${FLOOR}, ${y}px, calc(100dvh - 4rem))`);

export function pathOfHref(href: string): string {
    return href.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
}

async function loadCardGuide(url: string): Promise<CardGuide | null> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status === 403 ? "Your role can't open Documentation." : `HTTP ${res.status}`);
    const data: { guide?: CardGuide | null } = await res.json();
    return data.guide ?? null;
}

export function GuideCard({ basePathname, to }: { basePathname: string; to: (href: string) => string }) {
    const card = useSyncExternalStore(subscribeGuideCard, guideCardSnapshot, guideCardServerSnapshot);
    if (!card.open || !card.guide) return null;
    return <OpenGuideCard key={card.guide} slug={card.guide} card={card} basePathname={basePathname} to={to} />;
}

function OpenGuideCard({
    slug,
    card,
    basePathname,
    to,
}: {
    slug: string;
    card: GuideCardState;
    basePathname: string;
    to: (href: string) => string;
}) {
    const load = useKeyedLoad(slug, () => loadCardGuide(to(cardGuideHref(slug))));
    const guide = load.data;
    const task = guide?.tasks.find((t) => t.id === card.task) ?? null;
    const stepIndex = task ? Math.min(card.step, task.steps.length - 1) : 0;

    const box = useRef<HTMLElement>(null);
    const drag = useRef<{ id: number; x: number; y: number; right: number; bottom: number; moved: boolean } | null>(null);
    const [dragging, setDragging] = useState(false);

    const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0 || !box.current) return;
        if (e.target instanceof Element && e.target.closest("button, a")) return;
        const r = box.current.getBoundingClientRect();
        drag.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            right: window.innerWidth - r.right,
            bottom: window.innerHeight - r.bottom,
            moved: false,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId || !box.current) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (!d.moved) {
            if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
            d.moved = true;
            setDragging(true);
        }
        box.current.style.right = rightAt(d.right - dx);
        box.current.style.bottom = bottomAt(d.bottom - dy);
    };

    const onPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        drag.current = null;
        if (!d.moved) return;
        setDragging(false);
        moveGuideCard(d.right - (e.clientX - d.x), d.bottom - (e.clientY - d.y));
    };

    const dragHandle = {
        onPointerDown,
        onPointerMove,
        onPointerUp: onPointerEnd,
        onPointerCancel: onPointerEnd,
    };

    const title = task?.title ?? guide?.title ?? "Guide";
    const progress = task ? `${stepIndex + 1}/${task.steps.length}` : null;

    return (
        <DismissableLayer.Branch asChild>
            <aside
                ref={box}
                aria-label={`Guide: ${title}`}
                data-guide-card={card.minimised ? "pill" : "open"}
                onKeyDown={(e) => {
                    if (e.key !== "Escape" || card.minimised || e.defaultPrevented) return;
                    e.stopPropagation();
                    setGuideCardMinimised(true);
                }}
                className={cn(
                    "pointer-events-auto fixed z-[60] flex flex-col border bg-background text-foreground shadow-lg",
                    "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95",
                    card.minimised ? "max-w-[calc(100vw-1.5rem)] rounded-full" : "w-[min(22rem,calc(100vw-1.5rem))] rounded-xl",
                    dragging && "select-none",
                )}
                style={{
                    right: rightAt(card.x),
                    bottom: bottomAt(card.y),
                    maxHeight: card.minimised ? undefined : "calc(100dvh - 5rem)",
                }}
            >
                {card.minimised ? (
                    <div {...dragHandle} className={cn("flex touch-none items-center py-1 pl-2.5 pr-1", dragging ? "cursor-grabbing" : "cursor-grab")}>
                        <GripHorizontal className="size-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />
                        <button
                            type="button"
                            onClick={() => setGuideCardMinimised(false)}
                            aria-label={`Open the guide: ${title}`}
                            className="ml-1 flex min-h-9 min-w-0 items-center gap-2 rounded-full pl-2 pr-2 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring active:bg-press max-md:min-h-11"
                        >
                            <BookOpen className="size-4 shrink-0 text-brand-ink" aria-hidden="true" />
                            <span className="truncate">{title}</span>
                            {progress ? <span className="shrink-0 tabular-nums text-muted-foreground">{progress}</span> : null}
                        </button>
                        <button
                            type="button"
                            onClick={closeGuideCard}
                            aria-label="Close the guide"
                            className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:bg-press max-md:size-11"
                        >
                            <X className="size-4" aria-hidden="true" />
                        </button>
                    </div>
                ) : (
                    <>
                        <div
                            {...dragHandle}
                            className={cn(
                                "flex touch-none items-center gap-1 border-b py-1.5 pl-3 pr-1.5",
                                dragging ? "cursor-grabbing" : "cursor-grab",
                            )}
                        >
                            <GripHorizontal className="size-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />
                            <p className="min-w-0 flex-1 truncate text-sm font-semibold" title={title}>
                                {title}
                            </p>
                            <button
                                type="button"
                                onClick={() => setGuideCardMinimised(true)}
                                aria-label="Minimise the guide"
                                className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:bg-press max-md:size-11"
                            >
                                <Minus className="size-4" aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={closeGuideCard}
                                aria-label="Close the guide"
                                className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:bg-press max-md:size-11"
                            >
                                <X className="size-4" aria-hidden="true" />
                            </button>
                        </div>

                        {load.loading ? (
                            <div className="flex items-center justify-center gap-2 p-6 text-sm text-muted-foreground" aria-busy="true">
                                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                Opening the guide…
                            </div>
                        ) : load.error ? (
                            <div className="space-y-3 p-3 text-sm">
                                <p role="alert" className="text-destructive">
                                    Couldn&apos;t open the guide: {load.error}
                                </p>
                                <Button variant="outline" size="sm" onClick={load.reload}>
                                    Try again
                                </Button>
                            </div>
                        ) : !guide ? (
                            <NoGuide to={to} />
                        ) : task ? (
                            <TaskSteps guide={guide} task={task} stepIndex={stepIndex} basePathname={basePathname} to={to} />
                        ) : (
                            <TaskList guide={guide} basePathname={basePathname} to={to} />
                        )}
                    </>
                )}
            </aside>
        </DismissableLayer.Branch>
    );
}

function NoGuide({ to }: { to: (href: string) => string }) {
    return (
        <div className="space-y-3 p-3 text-sm">
            <p className="text-muted-foreground">There is no guide for this page yet, or your role can&apos;t open it.</p>
            <Button asChild variant="outline" size="sm">
                <Link href={to(DOCS_HREF)}>
                    <BookOpen aria-hidden="true" />
                    Browse all guides
                </Link>
            </Button>
        </div>
    );
}

function TaskList({ guide, basePathname, to }: { guide: CardGuide; basePathname: string; to: (href: string) => string }) {
    const here = pathOfHref(guide.href) === basePathname;
    return (
        <div className="relative min-h-0 overflow-y-auto overscroll-contain">
            <div className="space-y-1 p-3 pb-2">
                <p className="text-sm leading-6 text-muted-foreground">{guide.summary}</p>
                {here ? null : (
                    <Link
                        href={to(guide.href)}
                        className="inline-flex items-center gap-1 text-sm font-medium text-brand-ink underline-offset-4 hover:underline active:opacity-60 max-md:min-h-11"
                    >
                        Open {guide.title}
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                )}
            </div>
            {guide.tasks.length > 0 ? (
                <>
                    <p className="px-3 pt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">How do I…</p>
                    <ul className="p-1.5">
                        {guide.tasks.map((t) => (
                            <li key={t.id}>
                                <button
                                    type="button"
                                    onClick={() => openGuideTask(guide.slug, t.id)}
                                    className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring active:bg-press max-md:min-h-11"
                                >
                                    <span className="min-w-0 flex-1">{t.title}</span>
                                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                        {t.steps.length} {t.steps.length === 1 ? "step" : "steps"}
                                    </span>
                                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                </button>
                            </li>
                        ))}
                    </ul>
                </>
            ) : null}
            <div className="border-t p-1.5">
                <Link
                    href={to(guideHref(guide.slug))}
                    className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:bg-press max-md:min-h-11"
                >
                    <BookOpen className="size-4" aria-hidden="true" />
                    Read the full guide
                </Link>
            </div>
        </div>
    );
}

function TaskSteps({
    guide,
    task,
    stepIndex,
    basePathname,
    to,
}: {
    guide: CardGuide;
    task: CardTask;
    stepIndex: number;
    basePathname: string;
    to: (href: string) => string;
}) {
    const step = task.steps[stepIndex];
    const last = stepIndex === task.steps.length - 1;
    const here = step.go ? pathOfHref(step.go.href) === basePathname : false;

    return (
        <>
            <div className="flex items-center gap-2 px-3 pt-2.5">
                <p className="text-xs font-medium tabular-nums text-muted-foreground">
                    Step {stepIndex + 1} of {task.steps.length}
                </p>
                <div
                    className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-label="Steps done"
                    aria-valuemin={1}
                    aria-valuemax={task.steps.length}
                    aria-valuenow={stepIndex + 1}
                >
                    <div className="badge-brand h-full rounded-full transition-[width]" style={{ width: `${((stepIndex + 1) / task.steps.length) * 100}%` }} />
                </div>
            </div>

            <div className="relative min-h-0 space-y-3 overflow-y-auto overscroll-contain px-3 py-2.5" aria-live="polite">
                {stepIndex === 0 && task.needs ? <p className="rounded-md bg-muted/60 px-2 py-1.5 text-xs leading-5 text-muted-foreground">{task.needs}</p> : null}
                <p className="text-sm leading-6">{step.text}</p>
                {step.go ? (
                    here ? (
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Check className="size-3.5 text-emerald-600" aria-hidden="true" />
                            You are on {step.go.label}.
                        </p>
                    ) : (
                        <Button asChild variant="secondary" size="sm">
                            <Link href={to(step.go.href)}>
                                Take me to {step.go.label}
                                <ArrowRight aria-hidden="true" />
                            </Link>
                        </Button>
                    )
                ) : null}
                {step.shot ? <ShotFigure key={step.shot.href} shot={step.shot} src={to(step.shot.href)} /> : null}
            </div>

            <div className="flex items-center gap-1 border-t p-1.5">
                <Button variant="ghost" size="sm" onClick={showGuideTasks} aria-label={`All tasks in ${guide.title}`} title={`All tasks in ${guide.title}`}>
                    <List aria-hidden="true" />
                </Button>
                <div className="flex-1" />
                <Button variant="ghost" size="sm" disabled={stepIndex === 0} onClick={() => goToGuideStep(stepIndex - 1)}>
                    <ArrowLeft aria-hidden="true" />
                    Back
                </Button>
                {last ? (
                    <Button size="sm" onClick={closeGuideCard}>
                        <Check aria-hidden="true" />
                        Done
                    </Button>
                ) : (
                    <Button size="sm" onClick={() => goToGuideStep(stepIndex + 1)}>
                        Next
                        <ArrowRight aria-hidden="true" />
                    </Button>
                )}
            </div>
        </>
    );
}
