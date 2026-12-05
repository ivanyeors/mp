"use client";

import { useState, type KeyboardEvent } from "react";
import { opensKeyboard } from "@/hooks/use-screen-bottom-pin";
import type { LibraryAsset } from "@/lib/media-assets/library-view";
import {
  NO_SELECTION,
  pruneSelection,
  selectAll,
  selectRange,
  toggleSelected,
  type Selection,
} from "@/lib/media-assets/selection";

export function useLibrarySelection(visible: readonly LibraryAsset[]) {
  const [selection, setSelection] = useState<Selection>(NO_SELECTION);
  const [shown, setShown] = useState(visible);
  if (shown !== visible) {
    setShown(visible);
    const pruned = pruneSelection(selection, visible.map((a) => a.id));
    if (pruned !== selection) setSelection(pruned);
  }

  const order = () => visible.map((a) => a.id);
  const toggle = (id: string, range: boolean) =>
    setSelection((s) => (range ? selectRange(s, id, order()) : toggleSelected(s, id)));
  const selectAllShown = () => setSelection((s) => selectAll(s, order()));
  const clear = () => setSelection(NO_SELECTION);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as Element;
    if (!event.currentTarget.contains(target) || opensKeyboard(target)) return;
    if (event.key === "Escape" && selection.ids.size > 0) {
      event.preventDefault();
      clear();
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "a") {
      event.preventDefault();
      selectAllShown();
    }
  };

  return { selected: selection.ids, toggle, selectAll: selectAllShown, clear, onKeyDown };
}

export type LibrarySelection = ReturnType<typeof useLibrarySelection>;
