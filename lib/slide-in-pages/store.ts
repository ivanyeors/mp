import { unstable_cache } from "next/cache";

import { tableTag } from "@/lib/cache/public-tables";
import { supabaseAdmin } from "@/lib/supabase/server";
import { keepOutOfPageCache } from "@/lib/supabase/tagged-fetch";

import type { SlideInPageKey } from "./pages";
import type { SlideInSectionRow } from "./sections";

export const SLIDE_IN_SECTIONS_TAG = "slide-in-sections";

export type PublishedSlideInRow = Pick<
  SlideInSectionRow,
  "page" | "slug" | "section_type" | "position" | "visible" | "content"
>;

const PUBLISHED_COLUMNS = "page, slug, section_type, position, visible, content";

async function readPublishedSlideInRows(): Promise<PublishedSlideInRow[]> {
  const { data, error } = await supabaseAdmin()
    .from("slide_in_sections")
    .select(PUBLISHED_COLUMNS)
    .order("position", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as PublishedSlideInRow[];
}

const cachedPublishedSlideInRows = unstable_cache(readPublishedSlideInRows, ["slide-in-sections-published"], {
  tags: [SLIDE_IN_SECTIONS_TAG, tableTag("slide_in_sections")],
  revalidate: 60,
});

export async function getPublishedSlideInRows(): Promise<PublishedSlideInRow[]> {
  try {
    return await cachedPublishedSlideInRows();
  } catch (err) {
    console.error("[getPublishedSlideInRows]", err instanceof Error ? err.message : err);
    await keepOutOfPageCache();
    return [];
  }
}

export async function listSlideInRows(page: SlideInPageKey): Promise<SlideInSectionRow[]> {
  const { data, error } = await supabaseAdmin()
    .from("slide_in_sections")
    .select("*")
    .eq("page", page)
    .order("position", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as SlideInSectionRow[];
}
