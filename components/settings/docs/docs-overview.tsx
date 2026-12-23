"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, BookOpen, FileText, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/settings/empty-state";
import { NAV_GROUPS } from "@/components/settings/settings-sidebar-nav";
import { FollowAlongButton } from "@/components/settings/docs/follow-along-button";
import type { GuideIndexEntry } from "@/lib/admin-docs/registry";
import { searchGuides } from "@/lib/admin-docs/search";
import { guideHref } from "@/lib/admin-docs/slug";
import { DOC_AREAS, type DocGuide } from "@/lib/admin-docs/types";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";

const ICONS = new Map<string, ReactNode>(
    NAV_GROUPS.flatMap((g) => g.items.flatMap((i) => [i, ...(i.items ?? [])])).map((i) => [
        i.href,
        <i.Icon key={i.href} className="size-4" aria-hidden="true" />,
    ]),
);
const FALLBACK_ICON = <BookOpen className="size-4" aria-hidden="true" />;

export interface CommonTask {
    guide: string;
    task: string;
    title: string;
    guideTitle: string;
}

export function DocsOverview({
    index,
    common,
    articles,
    locale,
}: {
    index: GuideIndexEntry[];
    common: CommonTask[];
    articles: DocGuide[];
    locale: Locale;
}) {
    const [query, setQuery] = useState("");
    const to = (href: string) => withLocale(href, locale);
    const found = searchGuides(index, articles, query);
    const taskCount = index.reduce((n, g) => n + g.tasks.length, 0);

    return (
        <div className="w-full max-w-5xl space-y-8">
            <header className="space-y-4">
                <div className="space-y-1">
                    <h1 className="text-2xl font-semibold tracking-tight">Documentation</h1>
                    <p className="max-w-prose text-sm leading-6 text-muted-foreground">
                        A guide for every page of the Admin Panel: where things are, and the steps for each job. Press Follow along on any task to keep its
                        steps beside you while you work.
                    </p>
                </div>
                <div className="relative max-w-xl">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <Input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="What do you want to do?"
                        aria-label="Search the guides"
                        className="h-11 pl-9 pr-10 [&::-webkit-search-cancel-button]:hidden"
                    />
                    {query ? (
                        <button
                            type="button"
                            onClick={() => setQuery("")}
                            aria-label="Clear the search"
                            className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:bg-press"
                        >
                            <X className="size-4" aria-hidden="true" />
                        </button>
                    ) : null}
                </div>
            </header>

            {found ? (
                <section aria-label="Search results" aria-live="polite" className="space-y-6">
                    {found.tasks.length === 0 && found.guides.length === 0 && found.articles.length === 0 ? (
                        <EmptyState icon={Search}>
                            Nothing matches “{query.trim()}”. Try the name of a page, such as Orders, or a word for the job, such as refund.
                        </EmptyState>
                    ) : null}

                    {found.tasks.length > 0 ? (
                        <div className="space-y-2">
                            <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Tasks</h2>
                            <ul className="divide-y rounded-xl border">
                                {found.tasks.map((t) => (
                                    <li key={`${t.guide}/${t.task}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                                        <Link
                                            href={to(guideHref(t.guide, t.task))}
                                            className="min-w-0 flex-1 basis-56 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring active:opacity-60"
                                        >
                                            <p className="text-sm font-medium">{t.title}</p>
                                            <p className="text-sm leading-6 text-muted-foreground">
                                                {t.guideTitle} · {t.summary}
                                            </p>
                                        </Link>
                                        <FollowAlongButton guide={t.guide} task={t.task} title={t.title} />
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ) : null}

                    {found.guides.length > 0 ? (
                        <div className="space-y-2">
                            <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Pages</h2>
                            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                {found.guides.map((g) => (
                                    <GuideCardLink key={g.slug} guide={g} to={to} />
                                ))}
                            </ul>
                        </div>
                    ) : null}

                    {found.articles.length > 0 ? (
                        <div className="space-y-2">
                            <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">In depth</h2>
                            <ArticleList articles={found.articles} to={to} />
                        </div>
                    ) : null}
                </section>
            ) : (
                <>
                    {common.length > 0 ? (
                        <section aria-labelledby="common-tasks" className="space-y-2">
                            <h2 id="common-tasks" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                Common tasks
                            </h2>
                            <ul className="flex flex-wrap gap-2">
                                {common.map((t) => (
                                    <li key={`${t.guide}/${t.task}`}>
                                        <Link
                                            href={to(guideHref(t.guide, t.task))}
                                            title={t.guideTitle}
                                            className="inline-flex min-h-9 items-center rounded-full border bg-background px-3.5 text-sm font-medium transition-colors hover:border-foreground/30 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-press max-md:min-h-11"
                                        >
                                            {t.title}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ) : null}

                    {index.length === 0 ? (
                        <EmptyState icon={BookOpen}>No guide covers a page your role can open yet.</EmptyState>
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            {index.length} {index.length === 1 ? "page" : "pages"}, {taskCount} {taskCount === 1 ? "task" : "tasks"}. In the same order as the
                            sidebar.
                        </p>
                    )}

                    {DOC_AREAS.map((area) => {
                        const guides = index.filter((g) => g.area === area);
                        if (guides.length === 0) return null;
                        const id = `area-${area.toLowerCase().replaceAll(" ", "-")}`;
                        return (
                            <section key={area} aria-labelledby={id} className="space-y-3">
                                <h2 id={id} className="text-lg font-semibold tracking-tight">
                                    {area}
                                </h2>
                                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                    {guides.map((g) => (
                                        <GuideCardLink key={g.slug} guide={g} to={to} />
                                    ))}
                                </ul>
                            </section>
                        );
                    })}

                    {articles.length > 0 ? (
                        <section aria-labelledby="in-depth" className="space-y-3">
                            <div className="space-y-1">
                                <h2 id="in-depth" className="text-lg font-semibold tracking-tight">
                                    In depth
                                </h2>
                                <p className="max-w-prose text-sm leading-6 text-muted-foreground">
                                    Longer write-ups of how one part works, with its rules and numbers.
                                </p>
                            </div>
                            <ArticleList articles={articles} to={to} />
                        </section>
                    ) : null}
                </>
            )}
        </div>
    );
}

function GuideCardLink({ guide, to }: { guide: GuideIndexEntry; to: (href: string) => string }) {
    return (
        <li className="group/guide relative flex flex-col rounded-xl border p-4 transition hover:border-foreground/30 has-[a.guide-main:active]:bg-press">
            <div className="flex items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                    {ICONS.get(guide.href) ?? FALLBACK_ICON}
                </span>
                <h3 className="min-w-0 text-sm font-semibold">
                    <Link
                        href={to(guideHref(guide.slug))}
                        className="guide-main outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
                    >
                        {guide.title}
                    </Link>
                </h3>
            </div>
            <p className="mt-2 line-clamp-2 flex-1 text-sm leading-6 text-muted-foreground">{guide.summary}</p>
            <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                    {guide.tasks.length} {guide.tasks.length === 1 ? "task" : "tasks"}
                </span>
                <Link
                    href={to(guide.href)}
                    className="relative z-10 -my-2 inline-flex min-h-9 items-center gap-1 rounded-md font-medium text-brand-ink underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring active:opacity-60 max-md:min-h-11"
                >
                    Open page
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
            </div>
        </li>
    );
}

function ArticleList({ articles, to }: { articles: DocGuide[]; to: (href: string) => string }) {
    return (
        <ul className="grid gap-3 sm:grid-cols-2">
            {articles.map((a) => (
                <li key={a.slug}>
                    <Link
                        href={to(guideHref(a.slug))}
                        className="block h-full rounded-xl border p-4 transition hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-press"
                    >
                        <p className="flex items-center gap-2 text-sm font-semibold">
                            <FileText className="size-4 shrink-0" aria-hidden="true" />
                            {a.title}
                        </p>
                        <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted-foreground">{a.summary}</p>
                        <p className="mt-2 text-xs text-muted-foreground">Updated {a.updated}</p>
                    </Link>
                </li>
            ))}
        </ul>
    );
}
