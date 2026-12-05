import { invalidateTags } from "@/lib/cache/invalidate";
import { SLIDE_IN_SECTIONS_TAG } from "@/lib/slide-in-pages/store";

export const REPLACE_EVERYWHERE_CACHE_TAGS = [
  "site-settings",
  "locations",
  "categories",
  SLIDE_IN_SECTIONS_TAG,
] as const;

export function invalidateReplaceEverywhereCaches(): void {
  invalidateTags(...REPLACE_EVERYWHERE_CACHE_TAGS);
}
