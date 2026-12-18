import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PageBreadcrumbs } from "@/components/seo/page-breadcrumbs";

const trail = [
  { name: "Home", path: "/" },
  { name: "Blogs", path: "/blog" },
  { name: "A post", path: "/blog/a-post" },
];

function jsonLdUrls(html: string): string[] {
  const json = html.match(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? "{}";
  return (JSON.parse(json).itemListElement ?? []).map((item: { item: string }) => new URL(item.item).pathname);
}

describe("PageBreadcrumbs", () => {
  it("names the canonical language in its JSON-LD when the page is a copy in another language", () => {
    const html = renderToStaticMarkup(<PageBreadcrumbs trail={trail} locale="zh-CN" canonicalLocale="en-US" />);
    expect(jsonLdUrls(html)).toEqual(["/en-sg", "/en-sg/blog", "/en-sg/blog/a-post"]);
    expect(html).toContain('href="/zh-sg/blog"');
  });

  it("uses the page language for both when no canonical language is given", () => {
    const html = renderToStaticMarkup(<PageBreadcrumbs trail={trail} locale="zh-CN" />);
    expect(jsonLdUrls(html)).toEqual(["/zh-sg", "/zh-sg/blog", "/zh-sg/blog/a-post"]);
  });
});
