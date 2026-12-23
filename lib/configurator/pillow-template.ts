import {
  asSuggestions,
  rowsToPillowPlacements,
  type PillowPlacement,
  type PillowPlacementRow,
} from "@/lib/spatial-fillings/core";

export async function fetchPillowTemplate(
  templateId: number,
): Promise<{ id: number; placements: PillowPlacement[] }> {
  const res = await fetch(`/api/mp-config/assist?templateId=${templateId}`);
  const data = (await res.json()) as { placements?: PillowPlacementRow[]; error?: string };
  if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Load failed");
  return { id: templateId, placements: asSuggestions(rowsToPillowPlacements(data.placements ?? [])) };
}
