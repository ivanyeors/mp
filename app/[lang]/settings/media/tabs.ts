export const MEDIA_TABS = ["library", "duplicates", "landing", "google"] as const;
export type MediaTab = (typeof MEDIA_TABS)[number];

export function parseMediaTab(value: unknown): MediaTab {
  const tab = Array.isArray(value) ? value[0] : value;
  return MEDIA_TABS.find((t) => t === tab) ?? "library";
}
