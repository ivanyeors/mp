"use client";

import { useSyncExternalStore } from "react";

export const NOT_DUPLICATES_KEY = "media-library:not-duplicates";

export const groupKey = (assetIds: readonly string[]) => [...assetIds].sort().join(",");

const NONE: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
let unsaved: string | null = null;
let cached: { raw: string | null; keys: ReadonlySet<string> } = { raw: null, keys: NONE };

function parse(raw: string | null): ReadonlySet<string> {
  if (!raw) return NONE;
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? new Set(value.filter((k): k is string => typeof k === "string")) : NONE;
  } catch {
    return NONE;
  }
}

function stored(): string | null {
  if (unsaved !== null) return unsaved;
  try {
    return window.localStorage.getItem(NOT_DUPLICATES_KEY);
  } catch {
    return null;
  }
}

function read(): ReadonlySet<string> {
  const raw = stored();
  if (raw !== cached.raw) cached = { raw, keys: parse(raw) };
  return cached.keys;
}

function subscribe(listener: () => void) {
  const onStorage = () => {
    unsaved = null;
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function write(keys: ReadonlySet<string>) {
  const value = JSON.stringify([...keys].sort());
  try {
    if (keys.size === 0) window.localStorage.removeItem(NOT_DUPLICATES_KEY);
    else window.localStorage.setItem(NOT_DUPLICATES_KEY, value);
    unsaved = null;
  } catch {
    unsaved = value;
  }
  for (const listener of listeners) listener();
}

export function dismissGroup(key: string) {
  write(new Set([...read(), key]));
}

export function restoreGroups(keys: readonly string[]) {
  const next = new Set(read());
  for (const key of keys) next.delete(key);
  write(next);
}

// ponytail: per-browser, so another Staff member or device still sees the group; upgrade is a stored dismissal per group key
export function useNotDuplicates(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, read, () => NONE);
}
