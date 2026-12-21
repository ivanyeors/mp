"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useOncePerKey } from "@/hooks/use-once-per-key";
import { getApiErrorMessage } from "@/lib/utils";
import {
  toLibraryAsset,
  type LibraryAsset,
  type RawLibraryAsset,
} from "@/lib/media-assets/library-view";

export type MediaFolderRow = { id: string; name: string };
export type UsageEntry = { type: string; label: string; ref_id: string; href?: string };
type UsageMap = Record<string, UsageEntry[]>;
type UsageIndex = { byUrl: UsageMap; byAssetId: UsageMap };

export type MediaInitialData = {
  assets: { ok: true; assets: RawLibraryAsset[] };
  folders: { ok: true; folders: MediaFolderRow[] };
} | null;

const JSON_HEADERS = { "Content-Type": "application/json" };
const byFolderName = (a: MediaFolderRow, b: MediaFolderRow) => a.name.localeCompare(b.name);
const toFolders = (rows: MediaFolderRow[]) =>
  rows.map(({ id, name }) => ({ id, name })).sort(byFolderName);

export function useMediaLibrary(initialData: MediaInitialData, canEdit: boolean) {
  const [assets, setAssets] = useState<LibraryAsset[]>(() =>
    initialData ? initialData.assets.assets.map(toLibraryAsset) : [],
  );
  const [folders, setFolders] = useState<MediaFolderRow[]>(() =>
    initialData ? toFolders(initialData.folders.folders) : [],
  );
  const [loading, setLoading] = useState(!initialData);
  const [usageIndex, setUsageIndex] = useState<UsageIndex>({ byUrl: {}, byAssetId: {} });
  const [usageLoading, setUsageLoading] = useState(true);
  const [usageError, setUsageError] = useState(false);
  const [openedUsages, setOpenedUsages] = useState<UsageMap>({});

  const reloadAssets = useCallback(async () => {
    try {
      let res = await fetch("/api/media-assets");
      let data = await res.json();
      if (canEdit && data.ok && Array.isArray(data.assets) && data.assets.length === 0) {
        await fetch("/api/media-assets", {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ action: "backfill" }),
        });
        res = await fetch("/api/media-assets");
        data = await res.json();
      }
      if (data.ok && Array.isArray(data.assets)) {
        setAssets((data.assets as RawLibraryAsset[]).map(toLibraryAsset));
      } else {
        toast.error(getApiErrorMessage(data.error, "Couldn't load media files."));
      }
    } catch (error) {
      console.error("Couldn't load files.", error);
      toast.error("Couldn't load media files.");
    } finally {
      setLoading(false);
    }
  }, [canEdit]);

  const reloadFolders = useCallback(async () => {
    try {
      const res = await fetch("/api/media-folders");
      const data = await res.json();
      if (data.ok && Array.isArray(data.folders)) setFolders(toFolders(data.folders));
    } catch (error) {
      console.error("Couldn't load folders.", error);
    }
  }, []);

  const reloadUsage = useCallback(async () => {
    try {
      const res = await fetch("/api/media/usage");
      const data = await res.json();
      if (data.ok) setUsageIndex({ byUrl: data.usages ?? {}, byAssetId: data.byAssetId ?? {} });
      setUsageError(!data.ok);
    } catch (error) {
      console.error("Couldn't load usages.", error);
      setUsageError(true);
    } finally {
      setUsageLoading(false);
    }
  }, []);

  useOncePerKey(initialData ? null : "library", () => {
    void reloadAssets();
    void reloadFolders();
  });
  useOncePerKey("usage", () => void reloadUsage());

  const usagesOf = useCallback(
    (asset: Pick<LibraryAsset, "id" | "hosted_url">): UsageEntry[] =>
      openedUsages[asset.id] ??
      usageIndex.byAssetId[asset.id] ??
      (asset.hosted_url ? usageIndex.byUrl[asset.hosted_url] : undefined) ??
      [],
    [openedUsages, usageIndex],
  );

  const rememberUsages = useCallback((id: string, usages: UsageEntry[]) => {
    setOpenedUsages((prev) => ({ ...prev, [id]: usages }));
  }, []);

  const referencesMoved = useCallback(() => {
    setOpenedUsages({});
    return reloadUsage();
  }, [reloadUsage]);

  const updateAsset = useCallback((updated: LibraryAsset) => {
    setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  }, []);

  const upsertAsset = useCallback((raw: RawLibraryAsset) => {
    const asset = toLibraryAsset(raw);
    setAssets((prev) => [asset, ...prev.filter((a) => a.id !== asset.id)]);
  }, []);

  const removeAsset = useCallback((id: string) => {
    setAssets((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const updateAssets = useCallback((updated: readonly LibraryAsset[]) => {
    const byId = new Map(updated.map((a) => [a.id, a]));
    setAssets((prev) => prev.map((a) => byId.get(a.id) ?? a));
  }, []);

  const removeAssets = useCallback((ids: readonly string[]) => {
    const gone = new Set(ids);
    setAssets((prev) => prev.filter((a) => !gone.has(a.id)));
  }, []);

  const createFolder = async (name: string): Promise<MediaFolderRow | null> => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Enter a folder name.");
      return null;
    }
    try {
      const res = await fetch("/api/media-folders", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(getApiErrorMessage(data.error, "Couldn't create the folder."));
        return null;
      }
      const folder = { id: data.folder.id as string, name: data.folder.name as string };
      setFolders((prev) => [...prev, folder].sort(byFolderName));
      toast.success("Folder created");
      return folder;
    } catch (error) {
      console.error("Create folder error", error);
      toast.error("Couldn't create the folder.");
      return null;
    }
  };

  const renameFolder = async (id: string, name: string): Promise<boolean> => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Enter a folder name.");
      return false;
    }
    try {
      const res = await fetch(`/api/media-folders/${id}`, {
        method: "PATCH",
        headers: JSON_HEADERS,
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(getApiErrorMessage(data.error, "Couldn't rename the folder."));
        return false;
      }
      setFolders((prev) =>
        prev.map((f) => (f.id === id ? { id, name: data.folder.name as string } : f)).sort(byFolderName),
      );
      toast.success("Folder renamed");
      return true;
    } catch (error) {
      console.error("Rename folder error", error);
      toast.error("Couldn't rename the folder.");
      return false;
    }
  };

  const deleteFolder = async (id: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/media-folders/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(getApiErrorMessage(data.error, "Couldn't delete the folder."));
        return false;
      }
      setFolders((prev) => prev.filter((f) => f.id !== id));
      setAssets((prev) => prev.map((a) => (a.folder_id === id ? { ...a, folder_id: null } : a)));
      toast.success("Folder deleted");
      return true;
    } catch (error) {
      console.error("Delete folder error", error);
      toast.error("Couldn't delete the folder.");
      return false;
    }
  };

  return {
    assets,
    folders,
    loading,
    usageLoading,
    usageError,
    usagesOf,
    rememberUsages,
    referencesMoved,
    reloadAssets,
    reloadUsage,
    updateAsset,
    upsertAsset,
    removeAsset,
    updateAssets,
    removeAssets,
    createFolder,
    renameFolder,
    deleteFolder,
  };
}

export type MediaLibrary = ReturnType<typeof useMediaLibrary>;
export type FolderOps = Pick<MediaLibrary, "createFolder" | "renameFolder" | "deleteFolder">;
