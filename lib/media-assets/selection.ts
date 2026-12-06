export type Selection = { ids: ReadonlySet<string>; anchor: string | null };

export const NO_SELECTION: Selection = { ids: new Set(), anchor: null };

export function toggleSelected(selection: Selection, id: string): Selection {
  const ids = new Set(selection.ids);
  if (ids.has(id)) ids.delete(id);
  else ids.add(id);
  return { ids, anchor: id };
}

export function selectRange(selection: Selection, id: string, order: readonly string[]): Selection {
  const from = selection.anchor == null ? -1 : order.indexOf(selection.anchor);
  const to = order.indexOf(id);
  if (from < 0 || to < 0) return toggleSelected(selection, id);
  const select = !selection.ids.has(id);
  const ids = new Set(selection.ids);
  for (const rangeId of order.slice(Math.min(from, to), Math.max(from, to) + 1)) {
    if (select) ids.add(rangeId);
    else ids.delete(rangeId);
  }
  return { ids, anchor: id };
}

export function selectAll(selection: Selection, ids: readonly string[]): Selection {
  const all = new Set(ids);
  return { ids: all, anchor: selection.anchor != null && all.has(selection.anchor) ? selection.anchor : null };
}

export function pruneSelection(selection: Selection, visibleIds: readonly string[]): Selection {
  const visible = new Set(visibleIds);
  const anchor = selection.anchor != null && visible.has(selection.anchor) ? selection.anchor : null;
  const ids = [...selection.ids].filter((id) => visible.has(id));
  if (ids.length === selection.ids.size && anchor === selection.anchor) return selection;
  return { ids: new Set(ids), anchor };
}
