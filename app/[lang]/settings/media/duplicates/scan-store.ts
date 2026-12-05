"use client";

import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { getApiErrorMessage } from "@/lib/utils";

export type ScanProgress = { checked: number; total: number; stopping: boolean };

export const STOP_GRACE_MS = 500;

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

const listeners = new Set<() => void>();
let progress: ScanProgress | null = null;
let startedAt = 0;
let stopRequested = false;
let afterScan: (() => void) | null = null;

function publish(next: ScanProgress | null) {
  progress = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const pageOpen = () => listeners.size > 0;

export function useScanProgress(): ScanProgress | null {
  return useSyncExternalStore(
    subscribe,
    () => progress,
    () => null,
  );
}

export function onScanEnd(run: () => void) {
  afterScan = run;
}

export async function startScan(total: number) {
  if (progress) return;
  stopRequested = false;
  startedAt = Date.now();
  let checked = 0;
  publish({ checked, total, stopping: false });
  try {
    while (!stopRequested) {
      const res = await fetch("/api/media-assets/fingerprint", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !isCount(data.scanned) || !isCount(data.remaining)) {
        if (pageOpen()) toast.error(getApiErrorMessage(data?.error, "Couldn't check the images."));
        break;
      }
      checked += data.scanned;
      publish({ checked, total: checked + data.remaining, stopping: stopRequested });
      if (data.remaining === 0 || data.scanned === 0) break;
    }
  } catch (error) {
    console.error("Fingerprint scan failed.", error);
    if (pageOpen()) toast.error("Couldn't check the images.");
  } finally {
    publish(null);
    if (pageOpen()) afterScan?.();
  }
}

export function stopScan() {
  if (!progress || progress.stopping || Date.now() - startedAt < STOP_GRACE_MS) return;
  stopRequested = true;
  publish({ ...progress, stopping: true });
}
