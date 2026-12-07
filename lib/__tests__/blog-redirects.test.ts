import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";
import { blogSlugFate, MERGED_BLOG_SLUGS, RETIRED_BLOG_SLUGS } from "@/lib/blog-redirects";
import { headingId } from "@/lib/blog-structure";
import { markdownToPlainText } from "@/lib/seo/meta-description";

vi.mock("@/lib/supabase/middleware", () => ({ refreshSupabaseSession: vi.fn(async () => undefined) }));

const merged = Object.entries(MERGED_BLOG_SLUGS);

describe("blog consolidation map", () => {
  it("retires 12 posts and merges 60, with no slug in both", () => {
    expect(RETIRED_BLOG_SLUGS.size).toBe(12);
    expect(merged).toHaveLength(60);
    for (const [slug] of merged) expect(RETIRED_BLOG_SLUGS.has(slug)).toBe(false);
  });

  it("merges straight into a live post, never into another redirect", () => {
    for (const [, into] of merged) expect(blogSlugFate(into)).toBeNull();
  });

  it("knows nothing about live slugs or object keys", () => {
    expect(blogSlugFate("the-complete-guide-to-choosing-the-right-bolster-in-singapore")).toBeNull();
    expect(blogSlugFate("constructor")).toBeNull();
    expect(blogSlugFate("__proto__")).toBeNull();
  });
});

describe("internal links", () => {
  const live = new Set(readdirSync("data/blogs").filter((f) => f.endsWith(".mdx")).map((f) => f.slice(0, -4)));
  const sources = [
    "lib/seo/guides-content.ts",
    ...[...live].map((slug) => `data/blogs/${slug}.mdx`),
  ];

  it("only point at posts that exist and are not redirected", () => {
    const bad: string[] = [];
    for (const file of sources) {
      for (const [, slug] of readFileSync(file, "utf8").matchAll(/\/blog\/([a-z0-9-]+)/g)) {
        if (!live.has(slug) || blogSlugFate(slug)) bad.push(`${file} → ${slug}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("section links land on a heading that exists in the target post", () => {
    const ids = (slug: string) =>
      new Set(
        [...readFileSync(`data/blogs/${slug}.mdx`, "utf8").matchAll(/^#{2,3}\s+(.+?)\s*#*\s*$/gm)].map((m) =>
          headingId(markdownToPlainText(m[1])),
        ),
      );
    const bad: string[] = [];
    for (const file of sources) {
      for (const [, slug, id] of readFileSync(file, "utf8").matchAll(/\/blog\/([a-z0-9-]+)#([^)\s"]+)/g)) {
        if (live.has(slug) && !ids(slug).has(decodeURIComponent(id))) bad.push(`${file} → ${slug}#${id}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("the local copy holds no merged or retired post", () => {
    expect([...live].filter((slug) => blogSlugFate(slug))).toEqual([]);
  });
});

describe("proxy", () => {
  const event = { waitUntil: () => undefined } as unknown as NextFetchEvent;
  const run = async (path: string) => {
    const { proxy } = await import("@/proxy");
    return proxy(new NextRequest(`https://custom.mpillow.com${path}`), event);
  };
  const [from, into] = merged[0];

  it("301s a merged post to the post that absorbed it, in the same locale and in one hop from an old prefix", async () => {
    for (const [prefix, segment] of [["en-sg", "en-sg"], ["zh-sg", "zh-sg"], ["en-US", "en-sg"], ["zh-CN", "zh-sg"]]) {
      const res = await run(`/${prefix}/blog/${from}`);
      expect(res.status).toBe(301);
      expect(new URL(res.headers.get("location")!).pathname).toBe(`/${segment}/blog/${into}`);
    }
  });

  it("answers a retired post with 410 Gone", async () => {
    const res = await run(`/en-sg/blog/${[...RETIRED_BLOG_SLUGS][0]}`);
    expect(res.status).toBe(410);
    expect(await res.text()).toContain('href="/en-sg/blog"');
  });

  it("lets live posts and malformed slugs through", async () => {
    expect((await run("/en-sg/blog/the-complete-guide-to-choosing-the-right-bolster-in-singapore")).status).toBe(200);
    expect((await run("/en-sg/blog/%E0%A4%A")).status).toBe(200);
  });
});
