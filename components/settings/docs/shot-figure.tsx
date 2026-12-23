"use client";

import Image from "next/image";
import { Maximize2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { ShotView } from "@/lib/admin-docs/registry";
import { cn } from "@/lib/utils";

function Marked({ shot, src, sizes, eager }: { shot: ShotView; src: string; sizes: string; eager?: boolean }) {
    return (
        <span className="relative block">
            <Image
                src={src}
                alt={shot.alt}
                width={shot.width}
                height={shot.height}
                sizes={sizes}
                unoptimized
                loading={eager ? "eager" : "lazy"}
                className="block h-auto w-full"
            />
            {shot.marks.map((m) => (
                <span key={m.n} aria-hidden="true">
                    <span
                        className="absolute rounded-md ring-2 ring-[var(--brand-ink)] ring-offset-1 ring-offset-background/60"
                        style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` }}
                    />
                    <span
                        className="badge-brand absolute flex size-4 -translate-x-[70%] -translate-y-[70%] items-center justify-center rounded-full text-[9px] sm:size-5 sm:text-[11px] font-semibold leading-none shadow-sm"
                        style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }}
                    >
                        {m.n}
                    </span>
                </span>
            ))}
        </span>
    );
}

export function ShotLegend({ shot, className }: { shot: ShotView; className?: string }) {
    if (shot.marks.length === 0) return null;
    return (
        <ol className={cn("grid gap-x-6 gap-y-2 text-sm leading-6 sm:grid-cols-2", className)}>
            {shot.marks.map((m) => (
                <li key={m.n} className="flex gap-2">
                    <span className="badge-brand mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold leading-none">
                        {m.n}
                    </span>
                    <span>{m.label}</span>
                </li>
            ))}
        </ol>
    );
}

export function ShotFigure({
    shot,
    src,
    legend = false,
    eager = false,
    className,
}: {
    shot: ShotView;
    src: string;
    legend?: boolean;
    eager?: boolean;
    className?: string;
}) {
    return (
        <figure className={cn("space-y-3", className)}>
            <Dialog>
                <DialogTrigger
                    aria-label={`Enlarge the screenshot: ${shot.alt}`}
                    className="group/shot relative block w-full overflow-hidden rounded-lg border bg-muted/30 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring active:opacity-80"
                >
                    <Marked shot={shot} src={src} sizes="(min-width: 768px) 720px, 100vw" eager={eager} />
                    <span
                        aria-hidden="true"
                        className="absolute bottom-2 right-2 flex size-7 items-center justify-center rounded-md border bg-background/90 text-muted-foreground opacity-0 shadow-sm transition-opacity group-hover/shot:opacity-100 group-focus-visible/shot:opacity-100 max-md:opacity-100"
                    >
                        <Maximize2 className="size-3.5" />
                    </span>
                </DialogTrigger>
                <DialogContent className="z-[70] max-w-[min(96vw,1280px)] gap-3 p-3 sm:max-w-[min(96vw,1280px)] md:p-4">
                    <DialogTitle className="pr-8 text-sm font-medium">{shot.alt}</DialogTitle>
                    <DialogDescription className="sr-only">An enlarged screenshot from the guide.</DialogDescription>
                    <div className="relative max-h-[80dvh] overflow-auto rounded-md border">
                        <Marked shot={shot} src={src} sizes="96vw" eager />
                    </div>
                    {legend ? <ShotLegend shot={shot} /> : null}
                </DialogContent>
            </Dialog>
            {legend ? <ShotLegend shot={shot} /> : null}
        </figure>
    );
}
