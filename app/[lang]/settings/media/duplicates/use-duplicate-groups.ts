"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { useOncePerKey } from "@/hooks/use-once-per-key";
import type { DuplicateGroup } from "@/lib/media-assets/duplicates";
import { getApiErrorMessage } from "@/lib/utils";

export type ScanProgress = { checked: number; total: number };

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

export function useDuplicateGroups() {
  const [groups, setGroups] = useState<DuplicateGroup[]>([]);
  const [unscanned, setUnscanned] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanProgress | null>(null);
  const stopRequested = useRef(false);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/media-assets/duplicates");
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(getApiErrorMessage(data.error, "Couldn't look for duplicates."));
      setGroups(Array.isArray(data.groups) ? data.groups : []);
      setUnscanned(isCount(data.unscanned) ? data.unscanned : 0);
      setCheckedAt(new Date().toISOString());
      setFailed(false);
    } catch (error) {
      console.error("Couldn't look for duplicates.", error);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useOncePerKey("duplicates", () => void reload());

  const checkNow = async () => {
    if (scan) return;
    stopRequested.current = false;
    let checked = 0;
    setScan({ checked, total: unscanned });
    try {
      while (!stopRequested.current) {
        const res = await fetch("/api/media-assets/fingerprint", { method: "POST" });
        const data = await res.json();
        if (!res.ok || !data.ok || !isCount(data.scanned) || !isCount(data.remaining)) {
          toast.error(getApiErrorMessage(data.error, "Couldn't check the images."));
          break;
        }
        checked += data.scanned;
        setScan({ checked, total: checked + data.remaining });
        setUnscanned(data.remaining);
        if (data.remaining === 0 || data.scanned === 0) break;
      }
    } catch (error) {
      console.error("Fingerprint scan failed.", error);
      toast.error("Couldn't check the images.");
    } finally {
      setScan(null);
      await reload();
    }
  };

  const stopScan = () => {
    stopRequested.current = true;
  };

  return { groups, unscanned, loading, failed, checkedAt, scan, reload, checkNow, stopScan };
}

export type DuplicateGroups = ReturnType<typeof useDuplicateGroups>;
