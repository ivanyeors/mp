import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const INVALIDATED_BY_CALLER = new Map([
  ["lib/media/replace.ts", "its routes call invalidateReplaceEverywhereCaches, which carries BLOG_POSTS_TAG"],
  ["lib/media/migrate-public-apply.ts", "one-off image migration; the cache's hourly revalidate covers it"],
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !/\.(test|check)\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const writesBlogPosts = /from\(\s*["']blog_posts["']\s*\)\s*\.(insert|update|upsert|delete)\(/;

const writers = [...sourceFiles(join(root, "app")), ...sourceFiles(join(root, "lib"))]
  .map((file) => ({ path: relative(root, file), src: readFileSync(file, "utf8") }))
  .filter(({ src }) => writesBlogPosts.test(src.replace(/\s+/g, "")) || writesBlogPosts.test(src));

assert.ok(writers.length >= 3, `expected the known blog_posts writers, found ${writers.length}`);

for (const { path, src } of writers) {
  if (INVALIDATED_BY_CALLER.has(path)) continue;
  assert.match(
    src,
    /invalidateTag\(BLOG_POSTS_TAG\)/,
    `${path} writes blog_posts but never invalidates the published-posts cache`,
  );
}

const replaceCaches = readFileSync(join(root, "lib/media/replace-caches.ts"), "utf8");
assert.match(replaceCaches, /BLOG_POSTS_TAG,\n\]/);

const blogs = readFileSync(join(root, "lib/blogs.ts"), "utf8");
assert.match(blogs, /if \(error\) throw new Error\(error\.message\);\n\s+return \(data \?\? \[\]\) as BlogPostRow\[\];\n\s+\},\n\s+\['blog-posts-published'\]/);

console.log(`blog-cache-invalidation.check.ts: ok (${writers.length} writers)`);
