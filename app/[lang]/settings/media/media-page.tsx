"use client";

import { useState } from "react";
import { InfoTip } from "@/components/ui/info-tip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AddMediaMenu } from "./add-media-menu";
import {
  DuplicatesCount,
  DuplicatesTab,
  duplicatesTabName,
  useDuplicateView,
} from "./duplicates/duplicates-tab";
import { useDuplicateGroups } from "./duplicates/use-duplicate-groups";
import { LandingImagesTab } from "./landing/landing-images-tab";
import { LibraryTab } from "./library/library-tab";
import { parseMediaTab, type MediaTab } from "./tabs";
import { useMediaLibrary, type MediaInitialData } from "./use-media-library";

export type { MediaInitialData } from "./use-media-library";

export default function MediaPage({
  initialData,
  initialTab = "library",
}: {
  initialData?: MediaInitialData;
  initialTab?: MediaTab;
}) {
  const library = useMediaLibrary(initialData ?? null);
  const duplicates = useDuplicateGroups();
  const duplicateView = useDuplicateView(duplicates.groups, library.assets);
  const [tab, setTab] = useState<MediaTab>(initialTab);
  const [openAssetId, setOpenAssetId] = useState<string | null>(null);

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

  const addMedia = (
    <AddMediaMenu
      onAdded={() => {
        void library.reloadAssets();
        void library.reloadUsage();
      }}
      onOpenAsset={openAsset}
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
        </TabsList>
        <TabsContent value="library" forceMount className="data-[state=inactive]:hidden">
          <LibraryTab
            library={library}
            openAssetId={openAssetId}
            onOpenAssetChange={setOpenAssetId}
            addMedia={addMedia}
          />
        </TabsContent>
        <TabsContent value="duplicates">
          <DuplicatesTab duplicates={duplicates} view={duplicateView} library={library} onOpenAsset={openAsset} />
        </TabsContent>
        <TabsContent value="landing">
          <LandingImagesTab
            assets={library.assets}
            loading={library.loading}
            onReferencesMoved={() => void library.referencesMoved()}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
