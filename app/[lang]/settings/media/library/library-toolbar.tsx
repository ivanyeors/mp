"use client";

import { useState, type ReactNode } from "react";
import { FileSpreadsheet, LayoutGrid, List, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  KIND_OPTIONS,
  NO_FILTERS,
  SORT_OPTIONS,
  USAGE_OPTIONS,
  activeFilterCount,
  type LibraryFilters,
  type LibrarySort,
} from "@/lib/media-assets/library-view";
import { cn } from "@/lib/utils";
import { ReasonTooltip } from "./selection-bar";
import type { LibraryView } from "./use-library-view";

const ALL_TAGS = "*";

type Option<T extends string> = { value: T; label: string };

type ToolbarProps = {
  filters: LibraryFilters;
  onFiltersChange: (filters: LibraryFilters) => void;
  sort: LibrarySort;
  onSortChange: (sort: LibrarySort) => void;
  view: LibraryView;
  onViewChange: (view: LibraryView) => void;
  tags: string[];
  resultCount: number;
  folderControl: ReactNode;
  onExportList?: () => void;
  exportDisabledReason?: string | null;
};

const labelOf = <T extends string>(options: ReadonlyArray<Option<T>>, value: T) =>
  options.find((o) => o.value === value)?.label ?? value;

export function clearedFilters(filters: LibraryFilters): LibraryFilters {
  return { ...NO_FILTERS, folder: filters.folder };
}

function filterChips(filters: LibraryFilters): Array<{ key: string; label: string; clear: Partial<LibraryFilters> }> {
  const chips: Array<{ key: string; label: string; clear: Partial<LibraryFilters> }> = [];
  if (filters.search.trim()) chips.push({ key: "search", label: `Search: ${filters.search.trim()}`, clear: { search: "" } });
  if (filters.kind !== "all") chips.push({ key: "kind", label: `Kind: ${labelOf(KIND_OPTIONS, filters.kind)}`, clear: { kind: "all" } });
  if (filters.usage !== "all") chips.push({ key: "usage", label: `Usage: ${labelOf(USAGE_OPTIONS, filters.usage)}`, clear: { usage: "all" } });
  if (filters.tag != null) chips.push({ key: "tag", label: `Tag: ${filters.tag}`, clear: { tag: null } });
  return chips;
}

function ToolbarSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<Option<T>>;
  onChange: (value: T) => void;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger aria-label={label} className="h-9 w-auto min-w-0 shrink-0 gap-1 px-3">
        <span className="text-muted-foreground">{label}:</span> {labelOf(options, value)}
      </SelectTrigger>
      <SelectContent align="start" sheetTitle={label} className="w-auto min-w-44 max-w-72">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ChoiceGroup<T extends string>({
  name,
  label,
  value,
  options,
  onChange,
}: {
  name: string;
  label: string;
  value: T;
  options: ReadonlyArray<Option<T>>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="cursor-pointer">
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="peer sr-only"
            />
            <span className="inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm transition-colors peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring active:bg-press">
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ViewToggle({ view, onViewChange }: { view: LibraryView; onViewChange: (view: LibraryView) => void }) {
  const item = (value: LibraryView, label: string, Icon: typeof LayoutGrid) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-pressed={view === value}
      onClick={() => onViewChange(value)}
      className={cn("size-8 rounded-sm", view === value ? "bg-accent text-foreground" : "text-muted-foreground")}
    >
      <Icon aria-hidden />
    </Button>
  );
  return (
    <div role="group" aria-label="View" className="inline-flex shrink-0 items-center gap-0.5 rounded-md border bg-background p-0.5">
      {item("grid", "Grid view", LayoutGrid)}
      {item("list", "List view", List)}
    </div>
  );
}

function FiltersSheet({
  filters,
  patch,
  sort,
  onSortChange,
  tags,
  resultCount,
  onClear,
}: {
  filters: LibraryFilters;
  patch: (p: Partial<LibraryFilters>) => void;
  sort: LibrarySort;
  onSortChange: (sort: LibrarySort) => void;
  tags: string[];
  resultCount: number;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const count = activeFilterCount({ ...filters, search: "" });
  const tagOptions: Option<string>[] = [{ value: ALL_TAGS, label: "All" }, ...tags.map((t) => ({ value: t, label: t }))];

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" className="h-9 shrink-0" aria-label={count > 0 ? `Filters, ${count} active` : "Filters"}>
          <SlidersHorizontal aria-hidden />
          Filters
          {count > 0 && (
            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground">
              {count}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" mobilePreset="quick" className="max-h-[85svh]">
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Narrow the library and choose its order.</SheetDescription>
        </SheetHeader>
        <div className="space-y-5 overflow-y-auto px-4 pb-2">
          <ChoiceGroup name="media-kind" label="Kind" value={filters.kind} options={KIND_OPTIONS} onChange={(kind) => patch({ kind })} />
          <ChoiceGroup name="media-usage" label="Usage" value={filters.usage} options={USAGE_OPTIONS} onChange={(usage) => patch({ usage })} />
          {tags.length > 0 && (
            <ChoiceGroup
              name="media-tag"
              label="Tag"
              value={filters.tag ?? ALL_TAGS}
              options={tagOptions}
              onChange={(tag) => patch({ tag: tag === ALL_TAGS ? null : tag })}
            />
          )}
          <ChoiceGroup name="media-sort" label="Sort" value={sort} options={SORT_OPTIONS} onChange={onSortChange} />
        </div>
        <SheetFooter className="flex-row gap-2">
          <Button variant="outline" className="flex-1" onClick={onClear} disabled={count === 0}>
            Clear filters
          </Button>
          <Button className="flex-1" onClick={() => setOpen(false)}>
            Show {resultCount} {resultCount === 1 ? "file" : "files"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export function LibraryToolbar({
  filters,
  onFiltersChange,
  sort,
  onSortChange,
  view,
  onViewChange,
  tags,
  resultCount,
  folderControl,
  onExportList,
  exportDisabledReason = null,
}: ToolbarProps) {
  const patch = (p: Partial<LibraryFilters>) => onFiltersChange({ ...filters, ...p });
  const clear = () => onFiltersChange(clearedFilters(filters));
  const chips = filterChips(filters);
  const tagOptions: Option<string>[] = [{ value: ALL_TAGS, label: "All" }, ...tags.map((t) => ({ value: t, label: t }))];

  return (
    <div className="sticky top-0 z-20 space-y-2 border-b bg-background py-3 shadow-[-6px_0_0_var(--background),6px_0_0_var(--background)]">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 md:flex-none lg:hidden">{folderControl}</div>
        <div className="relative min-w-0 basis-full max-md:order-last md:min-w-[18rem] md:flex-1 md:basis-auto">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Search media"
            placeholder="Search name, alt text or tag"
            value={filters.search}
            onChange={(e) => patch({ search: e.target.value })}
            className="h-9 pl-9"
          />
        </div>
        <div className="hidden md:contents">
          <ToolbarSelect label="Kind" value={filters.kind} options={KIND_OPTIONS} onChange={(kind) => patch({ kind })} />
          <ToolbarSelect label="Usage" value={filters.usage} options={USAGE_OPTIONS} onChange={(usage) => patch({ usage })} />
          <ToolbarSelect
            label="Tag"
            value={filters.tag ?? ALL_TAGS}
            options={tagOptions}
            onChange={(tag) => patch({ tag: tag === ALL_TAGS ? null : tag })}
          />
          <ToolbarSelect label="Sort" value={sort} options={SORT_OPTIONS} onChange={onSortChange} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
        <p role="status" className="tabular-nums text-muted-foreground">
          {resultCount} {resultCount === 1 ? "file" : "files"}
        </p>
        {chips.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 max-md:order-last max-md:basis-full md:flex-1">
            {chips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => patch(chip.clear)}
                aria-label={`Remove filter ${chip.label}`}
                className="inline-flex h-7 max-w-full items-center gap-1 rounded-full border bg-muted/50 pl-2.5 pr-1.5 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-press max-md:h-8 md:max-w-[16rem]"
              >
                <span className="truncate">{chip.label}</span>
                <X className="size-3.5 shrink-0" aria-hidden />
              </button>
            ))}
            <Button variant="link" size="sm" className="h-7 px-1 max-md:min-h-8" onClick={clear}>
              Clear filters
            </Button>
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          {onExportList && (
            <ReasonTooltip reason={exportDisabledReason} side="bottom">
              <Button
                variant="outline"
                className="h-9 shrink-0 max-sm:w-9 max-sm:px-0"
                aria-label="Export list"
                disabled={exportDisabledReason != null}
                onClick={onExportList}
              >
                <FileSpreadsheet aria-hidden />
                <span className="max-sm:hidden">Export list</span>
              </Button>
            </ReasonTooltip>
          )}
          <div className="md:hidden">
            <FiltersSheet
              filters={filters}
              patch={patch}
              sort={sort}
              onSortChange={onSortChange}
              tags={tags}
              resultCount={resultCount}
              onClear={clear}
            />
          </div>
          <ViewToggle view={view} onViewChange={onViewChange} />
        </div>
      </div>
    </div>
  );
}
