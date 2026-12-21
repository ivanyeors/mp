"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SectionEditor } from "@/components/settings/page-builder/section-editor";
import {
  SectionTree,
  SECTION_TYPE_LABELS,
  isCustomLandingSection,
  sectionTitle,
} from "@/components/settings/page-builder/section-tree";
import { PreviewFrame } from "@/components/settings/page-builder/preview-frame";
import { PublishHistory } from "@/components/settings/page-builder/publish-history";
import { EMPTY_PENDING, PublishBar } from "@/components/settings/page-builder/publish-bar";
import { LANDING_PAGE_KEY, PagePicker } from "@/components/settings/page-builder/page-picker";
import { ExternalLink, Eye, History, MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
import { useMediaQuery } from "@/hooks/use-media-query";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { sortableMove, type SortableDragEndEvent } from "@/lib/dnd/sortable-move";
import type { PendingSummary } from "@/lib/page-builder/draft";
import type { LandingSection } from "@/lib/types/landing-sections";
import { CUSTOM_SECTION_TEMPLATES } from "@/lib/types/landing-sections";
import { InfoTip } from "@/components/ui/info-tip";

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function AddSectionDialog({
  onAdd,
  triggerClassName,
}: {
  onAdd: (type: string, slug: string) => void;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [slug, setSlug] = useState("");

  const handleCreate = () => {
    if (!selectedType || !slug) return;
    onAdd(selectedType, slug);
    setOpen(false);
    setSelectedType(null);
    setSlug("");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className={triggerClassName}>
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          Add section
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New section</DialogTitle>
          <DialogDescription>
            Choose a template and give your section a unique name.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <div className="grid grid-cols-2 gap-2">
            {CUSTOM_SECTION_TEMPLATES.map((tmpl) => (
              <button
                key={tmpl.type}
                onClick={() => {
                  setSelectedType(tmpl.type);
                  if (!slug) setSlug(slugify(tmpl.label));
                }}
                className={`rounded-lg border p-3 text-left text-sm transition-colors hover:bg-accent active:bg-press ${
                  selectedType === tmpl.type
                    ? "border-primary bg-primary/5"
                    : ""
                }`}
              >
                <div className="font-medium">{tmpl.label}</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {tmpl.description}
                </div>
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label className="text-sm">Section slug</Label>
            <Input
              value={slug}
              onChange={(e) => setSlug(slugify(e.target.value))}
              placeholder="e.g. my-new-section"
            />
            <p className="text-xs text-muted-foreground">
              Lowercase letters, numbers, and dashes only.
            </p>
          </div>

          <Button
            onClick={handleCreate}
            disabled={!selectedType || !slug}
            className="w-full"
          >
            Create section
          </Button>
          <DialogClose asChild>
            <Button variant="outline" className="w-full">
              Cancel
            </Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type PageBuilderInitialData = {
  ok: true;
  sections: LandingSection[];
  pending?: PendingSummary;
};

export default function PageBuilderPage({
  initialData,
  canEdit,
  canUpload,
}: {
  initialData?: PageBuilderInitialData;
  canEdit: boolean;
  canUpload: boolean;
}) {
  const [sections, setSections] = useState<LandingSection[]>(initialData?.sections ?? []);
  const [pending, setPending] = useState<PendingSummary>(initialData?.pending ?? EMPTY_PENDING);
  const [loading, setLoading] = useState(!initialData);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [previewLocale, setPreviewLocale] = useState<Locale>(DEFAULT_LOCALE);
  const [refreshKey, setRefreshKey] = useState(0);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [removing, setRemoving] = useState<LandingSection | null>(null);
  const inspectorDirty = useRef(false);
  const narrow = useMediaQuery("(max-width: 1023px)");

  const skipFirstFetch = useRef(initialData != null);

  const selected = useMemo(
    () => sections.find((s) => s.slug === selectedSlug) ?? null,
    [sections, selectedSlug],
  );

  const loadSections = useCallback(async () => {
    try {
      const res = await fetch("/api/landing-sections");
      if (!res.ok) throw new Error("Couldn't load.");
      const data = await res.json();
      setSections(data.sections);
      setPending(data.pending ?? EMPTY_PENDING);
    } catch {
      toast.error("Couldn't load sections.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      return;
    }
    loadSections();
  }, [loadSections]);

  const afterChange = useCallback(() => {
    loadSections();
    setRefreshKey((k) => k + 1);
  }, [loadSections]);

  const selectSection = useCallback((slug: string | null) => {
    if (
      inspectorDirty.current &&
      !window.confirm("Discard your unsaved edits to this section?")
    ) {
      return;
    }
    inspectorDirty.current = false;
    setSelectedSlug(slug);
  }, []);

  const resetAndRefresh = useCallback(() => {
    inspectorDirty.current = false;
    setSelectedSlug(null);
    afterChange();
  }, [afterChange]);

  const handleToggleVisibility = async (section: LandingSection) => {
    const newVisible = !section.visible;
    setSections((prev) =>
      prev.map((s) => (s.id === section.id ? { ...s, visible: newVisible } : s)),
    );

    try {
      const res = await fetch(`/api/landing-sections/${section.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visible: newVisible }),
      });
      if (!res.ok) throw new Error("Something went wrong.");
      toast.success(newVisible ? "Section shown" : "Section hidden");
      afterChange();
    } catch {
      setSections((prev) =>
        prev.map((s) => (s.id === section.id ? { ...s, visible: !newVisible } : s)),
      );
      toast.error("Couldn't update visibility.");
    }
  };

  const handleDelete = async (section: LandingSection) => {
    setRemoving(null);
    setSections((prev) => prev.filter((s) => s.id !== section.id));
    if (selectedSlug === section.slug) {
      inspectorDirty.current = false;
      setSelectedSlug(null);
    }

    try {
      const res = await fetch(`/api/landing-sections/${section.id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error ?? "Something went wrong.");
      }
      toast.success("Section removed. Publish to apply.");
      afterChange();
    } catch (err) {
      loadSections();
      toast.error(err instanceof Error ? err.message : "Couldn't remove the section.");
    }
  };

  const handleAddSection = async (type: string, slug: string) => {
    try {
      const res = await fetch("/api/landing-sections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section_type: type, slug, content: {} }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(typeof err.error === "string" ? err.error : "Couldn't create.");
      }
      const { section } = await res.json();
      setSelectedSlug(section.slug);
      toast.success("Section added");
      afterChange();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add the section.");
    }
  };

  const persistOrder = useCallback(
    async (ordered: LandingSection[]) => {
      setSections(ordered);
      try {
        const res = await fetch("/api/landing-sections/reorder", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ order: ordered.map((s) => s.id) }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(typeof body?.error === "string" ? body.error : "Couldn't reorder.");
        }
        toast.success("Order updated");
        afterChange();
      } catch (err) {
        loadSections();
        toast.error(err instanceof Error ? err.message : "Couldn't reorder.");
      }
    },
    [afterChange, loadSections],
  );

  const handleMove = (section: LandingSection, direction: -1 | 1) => {
    const from = sections.findIndex((s) => s.id === section.id);
    const to = from + direction;
    if (from === -1 || to < 0 || to >= sections.length) return;
    const next = [...sections];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    persistOrder(next);
  };

  const handleDragEnd = (event: SortableDragEndEvent) => {
    const next = sortableMove(sections, event, (s) => s.id);
    if (next) persistOrder(next);
  };

  const handleSectionSaved = (updated: LandingSection) => {
    setSections((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    afterChange();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-sm text-muted-foreground">Loading sections…</div>
      </div>
    );
  }

  const tree = (
    <SectionTree
      sections={sections}
      selectedSlug={selectedSlug}
      onSelect={selectSection}
      onToggleVisibility={handleToggleVisibility}
      onDelete={setRemoving}
      onMove={handleMove}
      onDragEnd={handleDragEnd}
      readOnly={!canEdit}
    />
  );

  const inspector = selected ? (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h2 className="truncate text-sm font-semibold">{sectionTitle(selected)}</h2>
        <span className="shrink-0 text-xs text-muted-foreground">
          {SECTION_TYPE_LABELS[selected.section_type] ?? selected.section_type}
        </span>
      </div>
      <SectionEditor
        key={selected.id}
        section={selected}
        onSave={handleSectionSaved}
        onCancel={() => selectSection(null)}
        onDirtyChange={(d) => {
          inspectorDirty.current = d;
        }}
        onRemove={isCustomLandingSection(selected) ? () => setRemoving(selected) : null}
        readOnly={!canEdit}
        canUpload={canUpload}
      />
    </div>
  ) : (
    <p className="text-sm text-muted-foreground">
      {canEdit
        ? "Pick a section in the list or the preview to edit it."
        : "Pick a section in the list or the preview to see its content."}
    </p>
  );

  const header = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Page Builder</h1>
          <InfoTip label="About Page Builder">
            <p>
              Drag to reorder, toggle visibility, and edit section content. Changes stay in a draft until you publish.
              Pick a sub page to edit the sheets the landing page opens.
            </p>
          </InfoTip>
          <PagePicker
            value={LANDING_PAGE_KEY}
            confirmLeave={() =>
              !inspectorDirty.current || window.confirm("Discard your unsaved edits to this section?")
            }
          />
        </div>
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <PublishBar pending={pending} onPublished={afterChange} onDiscarded={resetAndRefresh} readOnly={!canEdit} />
        <PublishHistory
          pending={pending}
          onRestored={resetAndRefresh}
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          triggerClassName="max-md:hidden"
          readOnly={!canEdit}
        />
        <Button variant="outline" size="sm" className="max-md:hidden" asChild>
          <a href="/" target="_blank" rel="noopener noreferrer">
            <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
            Live site
          </a>
        </Button>
        <Button variant="outline" size="sm" className="flex-1 md:hidden" onClick={() => setMobilePreviewOpen(true)}>
          <Eye className="mr-1.5 h-3.5 w-3.5" />
          Preview
        </Button>
        {canEdit ? <AddSectionDialog onAdd={handleAddSection} triggerClassName="max-md:flex-1" /> : null}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" className="size-11 shrink-0 md:hidden" aria-label="More page actions">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            <DropdownMenuItem className="min-h-11" onSelect={() => setHistoryOpen(true)}>
              <History />
              Publish history
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" asChild>
              <a href="/" target="_blank" rel="noopener noreferrer">
                <ExternalLink />
                Live site
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );

  const removeDialog = (
    <Dialog open={removing != null} onOpenChange={(open) => !open && setRemoving(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove &quot;{removing ? sectionTitle(removing) : ""}&quot;?</DialogTitle>
          <DialogDescription>
            It stays on the live site until you publish. After that it is gone, with its content
            in both languages, and History can&apos;t bring it back. To take it off the page for
            now, hide it instead.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={() => setRemoving(null)}>
            Cancel
          </Button>
          <Button variant="destructive" size="sm" onClick={() => removing && handleDelete(removing)}>
            Remove section
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );

  if (narrow) {
    return (
      <div className="space-y-4">
        {header}
        {removeDialog}
        <Button variant="outline" size="sm" className="w-full max-md:hidden" onClick={() => setMobilePreviewOpen(true)}>
          <Eye className="mr-1.5 h-3.5 w-3.5" />
          Preview
        </Button>
        {tree}

        <Sheet open={mobilePreviewOpen} onOpenChange={setMobilePreviewOpen}>
          <SheetContent side="bottom" className="h-[92vh] p-0">
            <SheetHeader className="border-b px-4 py-3">
              <SheetTitle>Preview</SheetTitle>
            </SheetHeader>
            <div className="flex h-[calc(92vh-3.5rem)] flex-col">
              <PreviewFrame
                locale={previewLocale}
                onLocaleChange={setPreviewLocale}
                selectedSlug={selectedSlug}
                onSelect={selectSection}
                refreshKey={refreshKey}
                initialDevice="mobile"
              />
            </div>
          </SheetContent>
        </Sheet>

        <Sheet open={selected != null} onOpenChange={(open) => !open && selectSection(null)}>
          <SheetContent
            side="bottom"
            className="h-[85vh] overflow-y-auto"
            onInteractOutside={(e) => e.preventDefault()}
          >
            <SheetHeader>
              <SheetTitle>{selected ? sectionTitle(selected) : "Section"}</SheetTitle>
            </SheetHeader>
            <div className="px-4 pb-6">{inspector}</div>
          </SheetContent>
        </Sheet>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {header}
      {removeDialog}
      <div
        className="grid gap-3 lg:grid-cols-[minmax(220px,260px)_minmax(0,1fr)_minmax(300px,340px)]"
        data-page-builder-shell=""
      >
        <aside className="min-w-0 space-y-2 overflow-y-auto lg:max-h-[calc(100vh-12rem)]">
          {tree}
        </aside>

        <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border">
          <PreviewFrame
            locale={previewLocale}
            onLocaleChange={setPreviewLocale}
            selectedSlug={selectedSlug}
            onSelect={selectSection}
            refreshKey={refreshKey}
          />
        </section>

        <aside className="min-w-0 overflow-y-auto rounded-lg border p-3 lg:max-h-[calc(100vh-12rem)]">
          {inspector}
        </aside>
      </div>
    </div>
  );
}
