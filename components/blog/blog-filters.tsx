"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { createContext, Suspense, use, useState } from "react";
import { useDebouncedCallback } from "@/hooks/use-debounced-callback";

interface BlogFiltersProps {
    children: React.ReactNode;
}

const LabelChoice = createContext<{ activeLabel: string | null; toggle: (label: string) => void }>({ activeLabel: null, toggle: () => {} });

const NO_SEARCH = new URLSearchParams();

export function BlogFilters({ children }: BlogFiltersProps) {
    return (
        <Suspense fallback={<FiltersFor searchParams={NO_SEARCH}>{children}</FiltersFor>}>
            <FiltersFromAddress>{children}</FiltersFromAddress>
        </Suspense>
    );
}

function FiltersFromAddress({ children }: BlogFiltersProps) {
    return <FiltersFor searchParams={useSearchParams()}>{children}</FiltersFor>;
}

function FiltersFor({ children, searchParams }: BlogFiltersProps & { searchParams: Pick<URLSearchParams, "get" | "toString"> }) {
    const router = useRouter();
    const pathname = usePathname() ?? "";

    const urlQuery = searchParams?.get("q") ?? "";
    const activeLabel = searchParams?.get("label");

    const [query, setQuery] = useState(urlQuery);
    const [seenUrlQuery, setSeenUrlQuery] = useState(urlQuery);
    const [ownQueriesInFlight, setOwnQueriesInFlight] = useState<string[]>([]);
    const [outsideNavigations, setOutsideNavigations] = useState(0);
    if (urlQuery !== seenUrlQuery) {
        setSeenUrlQuery(urlQuery);
        const landed = ownQueriesInFlight.indexOf(urlQuery);
        if (landed >= 0) {
            setOwnQueriesInFlight(ownQueriesInFlight.slice(landed + 1));
        } else {
            setOwnQueriesInFlight([]);
            setOutsideNavigations(outsideNavigations + 1);
            setQuery(urlQuery);
        }
    }
    const settlingQuery = ownQueriesInFlight.at(-1) ?? urlQuery;

    const go = (q: string, label: string | null | undefined) => {
        const params = new URLSearchParams(searchParams?.toString() ?? "");
        if (q) params.set("q", q);
        else params.delete("q");
        if (label) params.set("label", label);
        else params.delete("label");
        if (q !== settlingQuery) setOwnQueriesInFlight([...ownQueriesInFlight, q]);
        if (q !== settlingQuery || params.toString() !== (searchParams?.toString() ?? "")) {
            router.push(`${pathname}?${params.toString()}`);
        }
    };

    const pushQuery = useDebouncedCallback((q: string, typedDuring: number) => {
        if (typedDuring === outsideNavigations) go(q, activeLabel);
    }, 300);

    const toggleLabel = (label: string) => {
        pushQuery.cancel();
        go(query, activeLabel === label ? null : label);
    };

    return (
        <div className="flex flex-col gap-6 mb-12">
            <div className="relative max-w-md mx-auto w-full">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Search className="h-5 w-5 text-muted-foreground" />
                </div>
                <input
                    type="text"
                    value={query}
                    onChange={(e) => {
                        setQuery(e.target.value);
                        pushQuery(e.target.value, outsideNavigations);
                    }}
                    className="block w-full pl-10 pr-3 py-2 border border-input rounded-full bg-background focus:outline-none focus:ring-2 focus:ring-primary text-sm shadow-sm"
                    placeholder="Search articles..."
                />
            </div>

            <LabelChoice value={{ activeLabel: activeLabel ?? null, toggle: toggleLabel }}>{children}</LabelChoice>
        </div>
    );
}

export function BlogLabels({ labels }: { labels: string[] }) {
    const { activeLabel, toggle } = use(LabelChoice);
    if (labels.length === 0) return null;
    return (
        <div className="flex flex-wrap items-center justify-center gap-2">
            {labels.map((label) => {
                const isActive = activeLabel === label;
                return (
                    <button
                        key={label}
                        onClick={() => toggle(label)}
                        className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${isActive
                                ? "bg-primary text-primary-foreground shadow-md"
                                : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground border border-transparent hover:border-border"
                            }`}
                    >
                        {label}
                    </button>
                );
            })}
        </div>
    );
}
