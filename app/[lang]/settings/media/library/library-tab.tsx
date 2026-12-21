"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { FolderOpen, Image as ImageIcon, Loader2, SearchX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  ALL_MEDIA,
  NO_FILTERS,
  UNFILED,
  activeFilterCount,
  filterAssets,
  folderCounts,
  libraryTags,
  sortAssets,
  type LibraryAsset,
  type LibraryFilters,
  type LibrarySort,
} from "@/lib/media-assets/library-view";
import { getApiErrorMessage } from "@/lib/utils";
import type { MediaFolderRow, MediaLibrary } from "../use-media-library";
import { AssetActionsMenu, canReplace } from "./asset-actions-menu";
import { AssetDetailSheet } from "./asset-detail-sheet";
import { AssetGrid } from "./asset-grid";
import { AssetTable } from "./asset-table";
import { DeleteAssetDialog, type DeleteRequest } from "./delete-in-use-dialog";
import { DeleteFolderDialog, FolderNameDialog, type FolderNameRequest } from "./folder-dialogs";
import { FolderRail, FolderSelect, folderLabel } from "./folder-rail";
import { LibraryToolbar, clearedFilters } from "./library-toolbar";
import { ReplaceDialog, replaceCandidates } from "./replace-dialog";
import { SelectionBar, USAGE_CHECKING, exportList } from "./selection-bar";
import { useLibrarySelection } from "./use-library-selection";
import { useLibraryView } from "./use-library-view";

function EmptyState({ icon: Icon, title, children }: { icon: typeof ImageIcon; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-muted/20 px-6 py-16 text-center">
      <Icon className="h-10 w-10 text-muted-foreground opacity-60" aria-hidden />
      <h2 className="text-lg font-medium">{title}</h2>
      {children}
    </div>
  );
}

export function LibraryTab({
  library,
  openAssetId,
  onOpenAssetChange,
  onFolderChange,
  addMedia,
  canEdit,
}: {
  library: MediaLibrary;
  openAssetId: string | null;
  onOpenAssetChange: (id: string | null) => void;
  onFolderChange?: (folder: string) => void;
  addMedia: ReactNode;
  canEdit: boolean;
}) {
  const { assets, folders, loading, usageLoading, usageError, usagesOf } = library;
  const [filters, setFilters] = useState<LibraryFilters>(NO_FILTERS);
  const [sort, setSort] = useState<LibrarySort>("newest");
  const [view, setView] = useLibraryView();
  const [replaceTarget, setReplaceTarget] = useState<LibraryAsset | null>(null);
  const [deleteRequest, setDeleteRequest] = useState<DeleteRequest | null>(null);
  const [folderNameRequest, setFolderNameRequest] = useState<FolderNameRequest | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<MediaFolderRow | null>(null);
  const [nowMs] = useState(() => Date.now());

  const usesCount = useCallback((asset: LibraryAsset) => usagesOf(asset).length, [usagesOf]);
  const counts = useMemo(() => folderCounts(assets), [assets]);
  const tags = useMemo(() => libraryTags(assets), [assets]);
  const folder =
    filters.folder === ALL_MEDIA || filters.folder === UNFILED || folders.some((f) => f.id === filters.folder)
      ? filters.folder
      : ALL_MEDIA;
  const visible = useMemo(
    () => sortAssets(filterAssets(assets, { ...filters, folder }, usesCount), sort),
    [assets, filters, folder, usesCount, sort],
  );
  const selection = useLibrarySelection(visible);
  const selectedAssets = useMemo(() => visible.filter((a) => selection.selected.has(a.id)), [visible, selection.selected]);
  const openAsset = openAssetId ? (assets.find((a) => a.id === openAssetId) ?? null) : null;
  const openIndex = openAsset ? visible.findIndex((a) => a.id === openAsset.id) : -1;
  const prevId = openIndex > 0 ? visible[openIndex - 1].id : null;
  const nextId = openIndex >= 0 && openIndex < visible.length - 1 ? visible[openIndex + 1].id : null;
  const setFolder = (next: string) => {
    setFilters((prev) => ({ ...prev, folder: next }));
    onFolderChange?.(next);
  };

  const requestDelete = (asset: LibraryAsset) => {
    const usages = usagesOf(asset);
    setDeleteRequest({ asset, usages, deletable: !usages.some((u) => u.type === "email_campaign") });
  };

  const deleteAsset = async (asset: LibraryAsset, force: boolean) => {
    try {
      const res = await fetch(`/api/media-assets/${asset.id}${force ? "?force=true" : ""}`, { method: "DELETE" });
      const data = await res.json();
      if (res.status === 409 && data.usages) {
        setDeleteRequest({ asset, usages: data.usages, deletable: data.deletable !== false });
        return;
      }
      if (data.ok) {
        library.removeAsset(asset.id);
        if (openAssetId === asset.id) onOpenAssetChange(null);
        setDeleteRequest(null);
        toast.success("Asset deleted");
        void library.reloadUsage();
      } else {
        toast.error(getApiErrorMessage(data.error, "Couldn't delete."));
      }
    } catch (error) {
      console.error("Delete error", error);
      toast.error("Couldn't delete.");
    }
  };

  const startReplace = (asset: LibraryAsset) => {
    setReplaceTarget(asset);
    onOpenAssetChange(null);
  };

  const actions = (asset: LibraryAsset, appearance: "overlay" | "inline") => (
    <AssetActionsMenu
      asset={asset}
      uses={usesCount(asset)}
      appearance={appearance}
      onOpen={(a) => onOpenAssetChange(a.id)}
      onReplace={startReplace}
      onDelete={requestDelete}
      canEdit={canEdit}
    />
  );

  const folderNav = {
    folders,
    counts,
    value: folder,
    onChange: setFolder,
    onRename: (f: MediaFolderRow) => setFolderNameRequest({ mode: "rename", folder: f }),
    onDelete: setFolderToDelete,
    canEdit,
  };

  const createFolder = async (name: string) => {
    const created = await library.createFolder(name);
    if (created) setFolder(created.id);
    return created;
  };

  let content: ReactNode;
  if (loading) {
    content = (
      <div className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Loading media" />
      </div>
    );
  } else if (assets.length === 0) {
    content = (
      <EmptyState icon={ImageIcon} title="No media yet">
        <p className="max-w-sm text-sm text-muted-foreground">
          {canEdit
            ? "Upload images or import them from Google Drive to use them across the site."
            : "Nothing has been uploaded yet."}
        </p>
        {addMedia}
      </EmptyState>
    );
  } else if (visible.length === 0 && activeFilterCount(filters) > 0) {
    content = (
      <EmptyState icon={SearchX} title="No files match">
        <p className="text-sm text-muted-foreground">Try another search or fewer filters.</p>
        <Button variant="outline" onClick={() => setFilters(clearedFilters(filters))}>
          Clear filters
        </Button>
      </EmptyState>
    );
  } else if (visible.length === 0) {
    content = (
      <EmptyState icon={FolderOpen} title={`${folderLabel(folder, folders)} is empty`}>
        <p className="max-w-sm text-sm text-muted-foreground">
          {canEdit ? "Move files here from their details, or add new media." : "No files are in this folder."}
        </p>
        <Button variant="outline" onClick={() => setFolder(ALL_MEDIA)}>
          Show all media
        </Button>
      </EmptyState>
    );
  } else if (view === "list") {
    content = (
      <AssetTable
        assets={visible}
        folders={folders}
        usesCount={usesCount}
        usageLoading={usageLoading}
        sort={sort}
        onSortChange={setSort}
        onOpen={onOpenAssetChange}
        actions={(a) => actions(a, "inline")}
        selected={selection.selected}
        onToggle={selection.toggle}
        onToggleAll={selectedAssets.length === visible.length ? selection.clear : selection.selectAll}
      />
    );
  } else {
    content = (
      <AssetGrid
        assets={visible}
        usesCount={usesCount}
        usageLoading={usageLoading}
        onOpen={onOpenAssetChange}
        actions={(a) => actions(a, "overlay")}
        selected={selection.selected}
        onToggle={selection.toggle}
      />
    );
  }

  return (
    <div onKeyDown={selection.onKeyDown} className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-6">
      <aside className="sticky top-4 hidden lg:block">
        <FolderRail {...folderNav} onCreate={createFolder} />
      </aside>

      <div className={selectedAssets.length > 0 ? "min-w-0 space-y-4 pb-20 md:pb-36" : "min-w-0 space-y-4"}>
        <LibraryToolbar
          filters={filters}
          onFiltersChange={setFilters}
          sort={sort}
          onSortChange={setSort}
          view={view}
          onViewChange={setView}
          tags={tags}
          resultCount={visible.length}
          onExportList={selectedAssets.length === 0 && visible.length > 0 ? () => exportList(visible, folders, usageError ? null : usesCount) : undefined}
          exportDisabledReason={usageLoading ? USAGE_CHECKING : null}
          folderControl={<FolderSelect {...folderNav} onRequestCreate={() => setFolderNameRequest({ mode: "create" })} />}
        />
        {content}
        <p role="status" className="sr-only">
          {selectedAssets.length > 0 ? `${selectedAssets.length} selected` : ""}
        </p>
      </div>

      {selectedAssets.length > 0 && (
        <SelectionBar
          selected={selectedAssets}
          matchingCount={visible.length}
          onSelectAll={selection.selectAll}
          onClear={selection.clear}
          folders={folders}
          knownTags={tags}
          usesCount={usesCount}
          usageLoading={usageLoading}
          usageError={usageError}
          library={library}
          canEdit={canEdit}
        />
      )}

      <AssetDetailSheet
        asset={openAsset}
        prevId={prevId}
        nextId={nextId}
        onNavigate={onOpenAssetChange}
        onClose={() => onOpenAssetChange(null)}
        folders={folders}
        knownTags={tags}
        usages={openAsset ? usagesOf(openAsset) : []}
        usageLoading={usageLoading}
        nowMs={nowMs}
        onSaved={library.updateAsset}
        onUsagesLoaded={library.rememberUsages}
        onReferencesMoved={() => void library.referencesMoved()}
        onReplace={startReplace}
        onDelete={requestDelete}
        canEdit={canEdit}
      />

      <ReplaceDialog
        asset={replaceTarget}
        usages={replaceTarget ? usagesOf(replaceTarget) : []}
        candidates={assets}
        onClose={() => setReplaceTarget(null)}
        onReplaced={() => {
          setReplaceTarget(null);
          void library.referencesMoved();
        }}
      />

      <DeleteAssetDialog
        request={deleteRequest}
        canReplaceFirst={
          deleteRequest != null &&
          canReplace(deleteRequest.asset) &&
          replaceCandidates(deleteRequest.asset, assets).length > 0
        }
        onClose={() => setDeleteRequest(null)}
        onReplaceFirst={(asset) => {
          setDeleteRequest(null);
          startReplace(asset);
        }}
        onDelete={deleteAsset}
      />

      <FolderNameDialog
        request={folderNameRequest}
        onClose={() => setFolderNameRequest(null)}
        onSubmit={async (request, name) =>
          request.mode === "rename"
            ? library.renameFolder(request.folder.id, name)
            : (await createFolder(name)) != null
        }
      />

      <DeleteFolderDialog
        folder={folderToDelete}
        fileCount={folderToDelete ? (counts.byFolder[folderToDelete.id] ?? 0) : 0}
        onClose={() => setFolderToDelete(null)}
        onConfirm={async (f) => {
          const ok = await library.deleteFolder(f.id);
          if (ok && folder === f.id) setFolder(ALL_MEDIA);
          return ok;
        }}
      />
    </div>
  );
}
