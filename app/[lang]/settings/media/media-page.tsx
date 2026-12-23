"use client";

import { useState } from "react";
import { InfoTip } from "@/components/ui/info-tip";
import { usePasteFiles } from "@/hooks/use-paste-files";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AddMediaMenu } from "./add-media-menu";
import {
  DuplicatesCount,
  DuplicatesTab,
  duplicatesTabName,
  useDuplicateView,
} from "./duplicates/duplicates-tab";
import { useDuplicateGroups } from "./duplicates/use-duplicate-groups";
import { GooglePhotosTab } from "./google/google-photos-tab";
import { LandingImagesTab } from "./landing/landing-images-tab";
import { LibraryTab } from "./library/library-tab";
import { UploadDropZone, UploadQueuePanel, useUploadQueue } from "./library/upload-queue";
import { parseMediaTab, type MediaTab } from "./tabs";
import { useMediaLibrary, type MediaInitialData } from "./use-media-library";

export type { MediaInitialData } from "./use-media-library";

export default function MediaPage({
  initialData,
  initialTab = "library",
  canEdit,
}: {
  initialData?: MediaInitialData;
  initialTab?: MediaTab;
  canEdit: boolean;
}) {
  const library = useMediaLibrary(initialData ?? null, canEdit);
  const duplicates = useDuplicateGroups();
  const duplicateView = useDuplicateView(duplicates.groups, library.assets);
  const [tab, setTab] = useState<MediaTab>(initialTab);
  const [openAssetId, setOpenAssetId] = useState<string | null>(null);
  const [viewedFolder, setViewedFolder] = useState<string | null>(null);
  const uploads = useUploadQueue({
    onUploaded: library.upsertAsset,
    onBatchDone: () => void duplicates.reload(),
  });
  const uploadFolder = tab === "library" ? (library.folders.find((f) => f.id === viewedFolder) ?? null) : null;
  const addFiles = (files: File[]) => uploads.add(files, uploadFolder?.id ?? null);
  usePasteFiles(canEdit && tab === "library", addFiles);

  const selectTab = (next: string) => {
    const value = parseMediaTab(next);
    if (value === "duplicates" && tab !== "duplicates") void duplicates.reload();
    setTab(value);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", value);
    window.history.replaceState(window.history.state, "", url);
  };

  const openAsset = (id: string) => {
    if (tab !== "library") selectTab("library");
    setOpenAssetId(id);
  };

  const addMedia = canEdit ? (
    <AddMediaMenu
      folderId={uploadFolder?.id ?? null}
      onFiles={addFiles}
      onImported={library.upsertAsset}
      onOpenAsset={openAsset}
    />
  ) : null;

  const libraryTab = (
    <LibraryTab
      library={library}
      openAssetId={openAssetId}
      onOpenAssetChange={setOpenAssetId}
      onFolderChange={setViewedFolder}
      addMedia={addMedia}
      canEdit={canEdit}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h1 className="text-2xl font-bold tracking-tight">Media</h1>
          <InfoTip label="About media">
            <p>
              Every image, video and PDF the site uses. Open a file to change its name, alt text, folder and
              tags, or to see where it&apos;s used.
            </p>
          </InfoTip>
        </div>
        {addMedia}
      </div>

      <Tabs value={tab} onValueChange={selectTab} className="gap-4">
        <TabsList variant="line">
          <TabsTrigger value="library">Library</TabsTrigger>
          <TabsTrigger value="duplicates" aria-label={duplicatesTabName(duplicateView.visible.length)}>
            Duplicates
            <DuplicatesCount count={duplicateView.visible.length} />
          </TabsTrigger>
          <TabsTrigger value="landing">Landing images</TabsTrigger>
          <TabsTrigger value="google">Google profile</TabsTrigger>
        </TabsList>
        <TabsContent value="library" forceMount className="data-[state=inactive]:hidden">
          {canEdit ? (
            <UploadDropZone folderName={uploadFolder?.name ?? null} onFiles={addFiles}>
              {libraryTab}
            </UploadDropZone>
          ) : (
            libraryTab
          )}
        </TabsContent>
        <TabsContent value="duplicates">
          <DuplicatesTab
            duplicates={duplicates}
            view={duplicateView}
            library={library}
            onOpenAsset={openAsset}
            canEdit={canEdit}
          />
        </TabsContent>
        <TabsContent value="landing">
          <LandingImagesTab
            assets={library.assets}
            loading={library.loading}
            onReferencesMoved={() => void library.referencesMoved()}
            canEdit={canEdit}
          />
        </TabsContent>
        <TabsContent value="google">
          <GooglePhotosTab assets={library.assets} loading={library.loading} canEdit={canEdit} />
        </TabsContent>
      </Tabs>

      {canEdit ? (
        <UploadQueuePanel
          queue={uploads}
          onUseExisting={(asset) => {
            library.upsertAsset(asset);
            openAsset(asset.id);
          }}
        />
      ) : null}
    </div>
  );
}
