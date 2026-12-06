"use client";

import { useSyncExternalStore } from "react";

export type LibraryView = "grid" | "list";

export const LIBRARY_VIEW_KEY = "media-library:view";

const listeners = new Set<() => void>();
let unsaved: LibraryView | null = null;

function stored(): LibraryView {
  try {
    return window.localStorage.getItem(LIBRARY_VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

function read(): LibraryView {
  return unsaved ?? stored();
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

function write(view: LibraryView) {
  try {
    window.localStorage.setItem(LIBRARY_VIEW_KEY, view);
    unsaved = null;
  } catch {
    unsaved = view;
  }
  for (const listener of listeners) listener();
}

export function useLibraryView(): [LibraryView, (view: LibraryView) => void] {
  return [useSyncExternalStore(subscribe, read, () => "grid"), write];
}
