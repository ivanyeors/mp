"use client";

import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { getApiErrorMessage } from "@/lib/utils";

export type ScanProgress = { checked: number; total: number; stopping: boolean };
export type ScanState = { progress: ScanProgress | null; unscanned: number };

export const STOP_GRACE_MS = 500;

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

const IDLE: ScanState = { progress: null, unscanned: 0 };
const listeners = new Set<() => void>();
let state = IDLE;
let startedAt = 0;
let stopRequested = false;
let afterScan: (() => void) | null = null;

function publish(next: Partial<ScanState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const pageOpen = () => listeners.size > 0;

export function useScanState(): ScanState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => IDLE,
  );
}

export function recordUnscanned(count: number) {
  if (count !== state.unscanned) publish({ unscanned: count });
}

export function onScanEnd(run: () => void) {
  afterScan = run;
}

export async function startScan() {
  if (state.progress) return;
  stopRequested = false;
  startedAt = Date.now();
  let checked = 0;
  publish({ progress: { checked, total: state.unscanned, stopping: false } });
  try {
    while (!stopRequested) {
      const res = await fetch("/api/media-assets/fingerprint", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !isCount(data.scanned) || !isCount(data.remaining)) {
        if (pageOpen()) toast.error(getApiErrorMessage(data?.error, "Couldn't check the images."));
        break;
      }
      checked += data.scanned;
      publish({
        progress: { checked, total: checked + data.remaining, stopping: stopRequested },
        unscanned: data.remaining,
      });
      if (data.remaining === 0 || data.scanned === 0) break;
    }
  } catch (error) {
    console.error("Fingerprint scan failed.", error);
    if (pageOpen()) toast.error("Couldn't check the images.");
  } finally {
    publish({ progress: null });
    if (pageOpen()) afterScan?.();
  }
}

export function stopScan() {
  const { progress } = state;
  if (!progress || progress.stopping || Date.now() - startedAt < STOP_GRACE_MS) return;
  stopRequested = true;
  publish({ progress: { ...progress, stopping: true } });
}
