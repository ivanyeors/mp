import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

const { pathToRegexp } = createRequire(import.meta.url)("next/dist/compiled/path-to-regexp") as {
  pathToRegexp: (source: string, keys: unknown[], options: { strict: boolean; sensitive: boolean; delimiter: string }) => RegExp;
};

async function cacheControl(path: string) {
  const rules = (await nextConfig.headers?.()) ?? [];
  return rules
    .filter(({ source }) => pathToRegexp(source, [], { strict: true, sensitive: false, delimiter: "/" }).test(path))
    .flatMap(({ headers }) => headers)
    .filter(({ key }) => key.toLowerCase() === "cache-control")
    .map(({ value }) => value);
}

const A_DAY = "public, max-age=86400, stale-while-revalidate=604800";

describe("the public cache header", () => {
  it.each([
    "/mpillow-logo-400.webp",
    "/3way-side-sleep.jpg",
    "/og-image.png",
    "/neck-length.svg",
    "/Head-Shapes-GIF.gif",
    "/favicon.ico",
    "/audio/x",
    "/audio/a/b.mp3",
    "/fonts/x",
    "/fonts/noto-sans-sc/a.ttf",
    "/images/blogs/a.webp",
  ])("lets a browser reuse %s for a day", async (path) => {
    expect(await cacheControl(path)).toEqual([A_DAY]);
  });

  it.each([
    "/api/settings/docs/shot/1",
    "/api/media/a.png",
    "/api/x.webp",
    "/_next/static/chunks/a.css",
    "/_next/static/media/a.png",
    "/_next/image",
    "/sw.js",
    "/manifest.webmanifest",
    "/robots.txt",
    "/sitemap.xml",
    "/llms.txt",
    "/indexnow-key.txt",
    "/auth/callback",
    "/auth/a.png",
    "/r/card/a.png",
    "/apple-splash/a.png",
    "/en-sg/settings/docs/shot/1",
    "/en-sg/settings/docs/shot/1.png",
    "/",
    "/en-sg",
    "/en-sg/shop",
    "/en-sg/images",
    "/images",
  ])("never reaches %s", async (path) => {
    expect(await cacheControl(path)).toEqual([]);
  });
});
