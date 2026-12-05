"use client";

import { useCallback, useState } from "react";
import { useOncePerKey } from "@/hooks/use-once-per-key";
import type { DuplicateGroup } from "@/lib/media-assets/duplicates";
import { getApiErrorMessage } from "@/lib/utils";
import { onScanEnd, startScan, stopScan, useScanProgress } from "./scan-store";

export function useDuplicateGroups() {
  const [groups, setGroups] = useState<DuplicateGroup[]>([]);
  const [unscanned, setUnscanned] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const scan = useScanProgress();

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/media-assets/duplicates");
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(getApiErrorMessage(data.error, "Couldn't look for duplicates."));
      setGroups(Array.isArray(data.groups) ? data.groups : []);
      setUnscanned(typeof data.unscanned === "number" && data.unscanned >= 0 ? data.unscanned : 0);
      setCheckedAt(new Date().toISOString());
      setFailed(false);
    } catch (error) {
      console.error("Couldn't look for duplicates.", error);
      setGroups([]);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useOncePerKey("duplicates", () => {
    onScanEnd(() => void reload());
    void reload();
  });

  return {
    groups,
    unscanned,
    loading,
    failed,
    checkedAt,
    scan,
    reload,
    checkNow: () => void startScan(unscanned),
    stopScan,
  };
}

export type DuplicateGroups = ReturnType<typeof useDuplicateGroups>;
