import Link from "next/link";
import { ArrowRight, ArrowUpRight, BookOpen, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FollowAlongButton, KeepGuideButton } from "@/components/settings/docs/follow-along-button";
import { ShotFigure } from "@/components/settings/docs/shot-figure";
import { shotView } from "@/lib/admin-docs/registry";
import { guideHref } from "@/lib/admin-docs/slug";
import type { DocGuide, PageGuide } from "@/lib/admin-docs/types";

export function PageGuideView({
    guide,
    articles,
    related,
    to,
}: {
    guide: PageGuide;
    articles: DocGuide[];
    related: PageGuide[];
    to: (href: string) => string;
}) {
    const tour = shotView(guide.tour);
    const goodToKnow = guide.goodToKnow ?? [];
    const more = articles.length > 0 || related.length > 0;

    const contents = [
        ...(tour ? [{ id: "tour", label: "Where things are" }] : []),
        ...guide.tasks.map((t) => ({ id: t.id, label: t.title })),
        ...(goodToKnow.length ? [{ id: "good-to-know", label: "Good to know" }] : []),
        ...(more ? [{ id: "more", label: "Read next" }] : []),
    ];

    return (
        <article className="w-full max-w-5xl">
            <header className="space-y-3 border-b pb-6">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <Link href={to("/settings/docs")} className="underline-offset-4 hover:underline active:opacity-60">
                        Documentation
                    </Link>{" "}
                    · {guide.area}
                </p>
                <h1 className="text-2xl font-semibold tracking-tight">{guide.title}</h1>
                <p className="max-w-prose text-sm leading-6 text-muted-foreground">{guide.summary}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button asChild>
                        <Link href={to(guide.href)}>
                            Open {guide.title}
                            <ArrowUpRight aria-hidden="true" />
                        </Link>
                    </Button>
                    <KeepGuideButton guide={guide.slug} />
                    <p className="text-xs text-muted-foreground max-md:w-full">Updated {guide.updated}.</p>
                </div>
            </header>

            <div className="grid gap-10 pt-6 lg:grid-cols-[minmax(0,1fr)_13rem]">
                <div className="min-w-0 space-y-10">
                    {tour ? (
                        <section id="tour" aria-labelledby="tour-title" className="scroll-mt-20 space-y-3">
                            <h2 id="tour-title" className="text-lg font-semibold tracking-tight">
                                Where things are
                            </h2>
                            <ShotFigure shot={tour} src={to(tour.href)} legend eager />
                        </section>
                    ) : null}

                    {guide.tasks.length > 0 ? (
                        <section aria-labelledby="tasks-title" className="space-y-4">
                            <h2 id="tasks-title" className="text-lg font-semibold tracking-tight">
                                How do I…
                            </h2>
                            {guide.tasks.map((task) => (
                                <section
                                    key={task.id}
                                    id={task.id}
                                    aria-labelledby={`${task.id}-title`}
                                    className="scroll-mt-20 rounded-xl border p-4 md:p-5"
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                                        <div className="min-w-0 space-y-1">
                                            <h3 id={`${task.id}-title`} className="text-base font-semibold tracking-tight">
                                                {task.title}
                                            </h3>
                                            <p className="max-w-prose text-sm leading-6 text-muted-foreground">{task.summary}</p>
                                        </div>
                                        <FollowAlongButton guide={guide.slug} task={task.id} title={task.title} />
                                    </div>
                                    {task.needs ? (
                                        <p className="mt-3 flex max-w-prose gap-2 rounded-lg bg-muted/50 p-2.5 text-sm leading-6">
                                            <Info className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                            <span>{task.needs}</span>
                                        </p>
                                    ) : null}
                                    <ol className="mt-4 space-y-4">
                                        {task.steps.map((step, i) => {
                                            const shot = shotView(step.shot);
                                            return (
                                                <li key={i} className="flex gap-3">
                                                    <span
                                                        aria-hidden="true"
                                                        className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums"
                                                    >
                                                        {i + 1}
                                                    </span>
                                                    <div className="min-w-0 flex-1 space-y-2.5">
                                                        <p className="max-w-prose text-sm leading-6">
                                                            <span className="sr-only">Step {i + 1}: </span>
                                                            {step.text}
                                                        </p>
                                                        {step.go ? (
                                                            <Link
                                                                href={to(step.go.href)}
                                                                className="inline-flex items-center gap-1 text-sm font-medium text-brand-ink underline-offset-4 hover:underline active:opacity-60 max-md:min-h-11"
                                                            >
                                                                Go to {step.go.label}
                                                                <ArrowRight className="size-3.5" aria-hidden="true" />
                                                            </Link>
                                                        ) : null}
                                                        {shot ? <ShotFigure shot={shot} src={to(shot.href)} className="max-w-2xl" /> : null}
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ol>
                                </section>
                            ))}
                        </section>
                    ) : null}

                    {goodToKnow.length > 0 ? (
                        <section id="good-to-know" aria-labelledby="good-to-know-title" className="scroll-mt-20 space-y-3">
                            <h2 id="good-to-know-title" className="text-lg font-semibold tracking-tight">
                                Good to know
                            </h2>
                            <ul className="max-w-prose list-disc space-y-1.5 pl-5 text-sm leading-6">
                                {goodToKnow.map((line, i) => (
                                    <li key={i}>{line}</li>
                                ))}
                            </ul>
                        </section>
                    ) : null}

                    {more ? (
                        <section id="more" aria-labelledby="more-title" className="scroll-mt-20 space-y-3">
                            <h2 id="more-title" className="text-lg font-semibold tracking-tight">
                                Read next
                            </h2>
                            <ul className="grid gap-3 sm:grid-cols-2">
                                {articles.map((a) => (
                                    <li key={a.slug}>
                                        <Link
                                            href={to(guideHref(a.slug))}
                                            className="block h-full rounded-xl border p-4 transition hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-press"
                                        >
                                            <p className="flex items-center gap-2 text-sm font-medium">
                                                <BookOpen className="size-4 shrink-0" aria-hidden="true" />
                                                {a.title}
                                            </p>
                                            <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted-foreground">{a.summary}</p>
                                            <p className="mt-2 text-xs text-muted-foreground">In depth</p>
                                        </Link>
                                    </li>
                                ))}
                                {related.map((g) => (
                                    <li key={g.slug}>
                                        <Link
                                            href={to(guideHref(g.slug))}
                                            className="block h-full rounded-xl border p-4 transition hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-press"
                                        >
                                            <p className="text-sm font-medium">{g.title}</p>
                                            <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted-foreground">{g.summary}</p>
                                            <p className="mt-2 text-xs text-muted-foreground">{g.area}</p>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ) : null}
                </div>

                <nav aria-labelledby="on-this-page" className="hidden lg:block">
                    <div className="sticky top-6 space-y-2">
                        <h2 id="on-this-page" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            On this page
                        </h2>
                        <ul className="space-y-1 border-l text-sm">
                            {contents.map((c) => (
                                <li key={c.id}>
                                    <a
                                        href={`#${c.id}`}
                                        className="-ml-px block border-l border-transparent py-1 pl-3 text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground active:opacity-60"
                                    >
                                        {c.label}
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </div>
                </nav>
            </div>
        </article>
    );
}
