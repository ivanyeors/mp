import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isPerRequestRoute, perRequestRoute } from "../search-param-pages";

const at = (address: string) => {
  const url = new URL(address, "https://www.mpillow.com");
  return perRequestRoute(url.pathname, url.searchParams);
};

describe("a saved page asked with a query string", () => {
  it.each([
    ["/shop?category=c1", "/shop/filtered"],
    ["/shop?sort=price_asc", "/shop/filtered"],
    ["/shop?search=", "/shop/filtered"],
    ["/shop?page=2", "/shop/filtered"],
    ["/shop/slope-mattress?variant=v1", "/shop/slope-mattress/variant"],
    ["/blog?q=neck", "/blog/filtered"],
    ["/blog?label=Bolster", "/blog/filtered"],
    ["/faq?q=how-long-delivery", "/faq/question"],
  ])("%s is made for the request, by %s", (address, route) => {
    expect(at(address)).toBe(route);
  });

  it.each(["/shop", "/shop?utm_source=x&gclid=1", "/shop?variant=v1", "/blog?utm_campaign=q", "/faq", "/shop/cart?variant=v1", "/shop/checkout?variant=v1", "/points?q=1"])(
    "%s is answered by the saved page",
    (address) => {
      expect(at(address)).toBeNull();
    },
  );

  it("has a page on disk for every route it names, and no address of its own", () => {
    for (const [route, dir] of [
      ["/shop/filtered", "shop/(index)/filtered"],
      ["/shop/slope-mattress/variant", "shop/[slug]/variant"],
      ["/blog/filtered", "blog/(index)/filtered"],
      ["/faq/question", "faq/question"],
    ]) {
      expect(isPerRequestRoute(route!), route).toBe(true);
      expect(fs.existsSync(path.join(process.cwd(), "app/[lang]", dir!, "page.tsx")), dir).toBe(true);
    }
    for (const page of ["/shop", "/shop/slope-mattress", "/blog/sleep-tips", "/faq"]) expect(isPerRequestRoute(page), page).toBe(false);
  });

  it("covers every search parameter the per-request pages read", () => {
    const read = (file: string) => fs.readFileSync(path.join(process.cwd(), "app/[lang]", file), "utf8");
    const used = (source: string) => [...source.matchAll(/\bsp\.(\w+)/g)].map((m) => m[1]!);
    for (const name of used(read("shop/(index)/shop-results.tsx"))) expect(at(`/shop?${name}=1`), name).toBe("/shop/filtered");
    for (const name of used(read("blog/(index)/blog-results.tsx"))) expect(at(`/blog?${name}=1`), name).toBe("/blog/filtered");
  });
});
