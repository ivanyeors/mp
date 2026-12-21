import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { Permission } from "@/lib/auth/permissions";

export const MEDIA_VIEW_SUFFIX = "_media_view_for_inventory_and_configure.sql";

export function findMediaViewMigration(dir = "supabase/migrations"): string | null {
  const found = readdirSync(dir).filter((name) => name.endsWith(MEDIA_VIEW_SUFFIX));
  if (found.length > 1) throw new Error(`more than one *${MEDIA_VIEW_SUFFIX} in ${dir}: ${found.join(", ")}`);
  return found.length ? join(dir, found[0]) : null;
}

export const MEDIA_VIEW_FOR: readonly Permission[] = ["inventory", "configure"];

export function withMediaView<K extends string>(keys: Iterable<K>): Set<string> {
  const held = new Set<string>(keys);
  if (MEDIA_VIEW_FOR.some((k) => held.has(k))) held.add("media");
  return held;
}
