import type { Permission } from "@/lib/auth/permissions";

export const MEDIA_VIEW_MIGRATION = "supabase/migrations/20261221170800_media_view_for_inventory_and_configure.sql";

export const MEDIA_VIEW_FOR: readonly Permission[] = ["inventory", "configure"];

export function withMediaView<K extends string>(keys: Iterable<K>): Set<string> {
  const held = new Set<string>(keys);
  if (MEDIA_VIEW_FOR.some((k) => held.has(k))) held.add("media");
  return held;
}
