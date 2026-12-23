import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PUBLIC_TABLES } from "@/lib/cache/public-tables";

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => null }));

const { REPLACE_EVERYWHERE_CACHE_TAGS } = await import("@/lib/media/replace-caches");

const root = path.resolve(__dirname, "../../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const tablesIn = (src: string) => new Set([...src.matchAll(/\.from\("([a-z_]+)"\)/g)].map((m) => m[1]));

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !f.includes("__tests__") && !f.includes("node_modules"))
    .map((f) => path.join(dir, f));
}

function tagsIn(src: string): string[] {
  const tags: string[] = [];
  for (const list of src.matchAll(/tags:\s*\[([^\]]*)\]/g)) {
    for (const raw of list[1].split(",").map((t) => t.trim()).filter(Boolean)) {
      const literal = raw.match(/^"([^"]+)"$/);
      const constant = src.match(new RegExp(`const ${raw}\\s*=\\s*"([^"]+)"`));
      tags.push(literal?.[1] ?? constant?.[1] ?? `unresolved:${raw}`);
    }
  }
  return tags;
}

describe("after Replace everywhere or Merge, no cached reader keeps serving a rewritten URL", () => {
  const rewritten = tablesIn(read("lib/media/replace.ts"));
  const tableTagsIn = (src: string) => [...src.matchAll(/tableTag\("([a-z_]+)"\)/g)].map((m) => m[1]!);
  const readers = [...sourceFiles("app"), ...sourceFiles("lib")]
    .map((file) => ({ file, src: read(file) }))
    .filter(({ src }) => src.includes("unstable_cache("))
    .filter(({ src }) => [...tablesIn(src)].some((t) => rewritten.has(t)));

  it("covers the tables replace.ts writes", () => {
    for (const table of ["site_settings", "partners", "categories", "slide_in_sections", "blog_posts", "product_images"]) {
      expect(rewritten.has(table), table).toBe(true);
    }
  });

  it("leaves a reader's table tag to the write itself, which drops it only for a listed table", () => {
    const tables = readers.flatMap(({ src }) => tableTagsIn(src));
    expect(tables).toContain("blog_posts");
    for (const table of tables) expect(PUBLIC_TABLES.has(table), table).toBe(true);
  });

  it("invalidates every tag an unstable_cache over a table replace.ts writes uses, and no other", () => {
    const tagged = new Set(readers.flatMap(({ file, src }) => tagsIn(src.replace(/,?\s*tableTag\("[a-z_]+"\)/g, "")).map((tag) => `${tag} (${file})`)));
    const used = new Set([...tagged].map((t) => t.split(" (")[0]));
    for (const entry of tagged) {
      expect(REPLACE_EVERYWHERE_CACHE_TAGS as readonly string[], entry).toContain(entry.split(" (")[0]);
    }
    expect([...used].sort()).toEqual([...REPLACE_EVERYWHERE_CACHE_TAGS].sort());
  });
});
