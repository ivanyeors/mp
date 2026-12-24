"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const SORT_OPTIONS = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "name_asc", label: "Name A–Z" },
] as const;

export type SortOption = (typeof SORT_OPTIONS)[number]["value"];

type Search = Pick<URLSearchParams, "get" | "toString">;
const NO_SEARCH = new URLSearchParams();

export function ShopFilters() {
  return (
    <Suspense fallback={<FiltersFor searchParams={NO_SEARCH} />}>
      <FiltersFromAddress />
    </Suspense>
  );
}

function FiltersFromAddress() {
  return <FiltersFor searchParams={useSearchParams()} />;
}

function FiltersFor({ searchParams }: { searchParams: Search }) {
  const router = useRouter();
  const sort = searchParams.get("sort") ?? "newest";

  function updateParam(key: string, value: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === null || value === "") {
      params.delete(key);
    } else {
      params.set(key, value);
    }
    params.delete("page");
    router.push(`?${params.toString()}`);
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
      <div className="shrink-0">
        <Select value={sort} onValueChange={(val) => updateParam("sort", val)}>
          <SelectTrigger className="min-w-[10rem]">
            <SelectValue placeholder="Sort by" />
          </SelectTrigger>
          <SelectContent>
            {SORT_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
