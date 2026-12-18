import { describe, expect, it } from "vitest";

import { enUS } from "@/lib/i18n/messages/en-US";
import {
  articleBreadcrumbTrail,
  buildBreadcrumbJsonLd,
  crumbLabels,
  homeCrumb,
  productBreadcrumbTrail,
  type Crumb,
} from "@/lib/seo/breadcrumbs";
import { getSiteOrigin } from "@/lib/site-url";
import type { Product } from "@/lib/types/ecommerce";

type ListItem = { "@type": string; position: number; name: string; item: string };

function items(lang: string, trail: readonly Crumb[]): ListItem[] {
  const ld = buildBreadcrumbJsonLd(lang, trail);
  expect(ld["@type"]).toBe("BreadcrumbList");
  expect(ld["@context"]).toBe("https://schema.org");
  return ld.itemListElement as ListItem[];
}

const product = {
  slug: "pillow-case",
  category: { slug: "accessories", content: { "en-US": { name: "Accessories" }, "zh-CN": { name: "配件" } } },
} as unknown as Product;

describe("buildBreadcrumbJsonLd", () => {
  it.each([
    ["en-US", "en-sg"],
    ["zh-CN", "zh-sg"],
  ])("%s: positions 1..n, absolute %s URLs, none repeated", (lang, segment) => {
    const list = items(lang, articleBreadcrumbTrail({ lang, slug: "neck-fit", title: "Neck fit" }));
    const origin = getSiteOrigin();
    expect(list.map((i) => i.position)).toEqual([1, 2, 3]);
    expect(list.map((i) => i.item)).toEqual([
      `${origin}/${segment}`,
      `${origin}/${segment}/blog`,
      `${origin}/${segment}/blog/neck-fit`,
    ]);
    expect(origin).toMatch(/^https?:\/\/[^/]+$/);
    expect(new Set(list.map((i) => i.item)).size).toBe(list.length);
  });

  it("the product trail keeps its category link visible but out of the JSON-LD, so no URL repeats", () => {
    const trail = productBreadcrumbTrail({ lang: "en-US", product, title: "Pillow case" });
    expect(trail.map((c) => c.path)).toEqual(["/", "/shop", "/shop?category=accessories", "/shop/pillow-case"]);
    const list = items("en-US", trail);
    expect(list.map((i) => i.position)).toEqual([1, 2, 3]);
    expect(list.map((i) => i.name)).toEqual(["Home", "Shop", "Pillow case"]);
    expect(new Set(list.map((i) => i.item)).size).toBe(list.length);
  });

  it("the product trail without a category has three crumbs", () => {
    const trail = productBreadcrumbTrail({ lang: "en-US", product: { ...product, category: null }, title: "Pillow case" });
    expect(items("en-US", trail)).toHaveLength(3);
  });
});

describe("crumb names", () => {
  it("are English on en-US", () => {
    expect(crumbLabels("en-US")).toEqual({ home: "Home", shop: "Shop", blog: "Blogs", faq: "FAQ" });
  });

  it("are not the English strings on zh-CN, in labels and in the trails built from them", () => {
    const zh = crumbLabels("zh-CN");
    const en = crumbLabels("en-US");
    for (const key of Object.keys(en) as (keyof typeof en)[]) expect(zh[key]).not.toBe(en[key]);
    expect(homeCrumb("zh-CN").name).toBe(zh.home);
    const names = items("zh-CN", productBreadcrumbTrail({ lang: "zh-CN", product, title: "枕套" })).map((i) => i.name);
    expect(names).toEqual([zh.home, zh.shop, "枕套"]);
    expect(names).not.toContain(enUS.breadcrumbs.home);
    const visible = productBreadcrumbTrail({ lang: "zh-CN", product, title: "枕套" }).map((c) => c.name);
    expect(visible).toContain("配件");
  });
});
