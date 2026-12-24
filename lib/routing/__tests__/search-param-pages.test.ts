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
    ["/appointments?type=customisation", "/appointments/booking"],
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
      ["/appointments/booking", "appointments/booking"],
    ]) {
      expect(isPerRequestRoute(route!), route).toBe(true);
      expect(fs.existsSync(path.join(process.cwd(), "app/[lang]", dir!, "page.tsx")), dir).toBe(true);
    }
    for (const page of ["/shop", "/shop/slope-mattress", "/blog/sleep-tips", "/faq"]) expect(isPerRequestRoute(page), page).toBe(false);
  });

  const READERS: [file: string, read: RegExp, address: string, route: string, params: string[]][] = [
    ["app/[lang]/shop/(index)/shop-results.tsx", /\bsp\.(\w+)/g, "/shop", "/shop/filtered", ["category", "page", "search", "sort"]],
    ["app/[lang]/blog/(index)/filtered/page.tsx", /\bquery\.(\w+)/g, "/blog", "/blog/filtered", ["label", "q"]],
    ["components/marketing/faq-page.tsx", /\bsp\.(\w+)/g, "/faq", "/faq/question", ["q"]],
    ["app/[lang]/shop/[slug]/variant/page.tsx", /\{ (\w+) \} = await searchParams/g, "/shop/slope-mattress", "/shop/slope-mattress/variant", ["variant"]],
    ["app/[lang]/appointments/booking/page.tsx", /\{ (type)(?:, (?:item|visit))* \} = await searchParams/g, "/appointments", "/appointments/booking", ["type"]],
  ];

  it.each(READERS)("sends every parameter %s reads to the per-request page", (file, read, address, route, params) => {
    const used = [...new Set([...fs.readFileSync(path.join(process.cwd(), file), "utf8").matchAll(read)].map((m) => m[1]!))].sort();
    expect(used).toEqual(params);
    for (const name of used) expect(at(`${address}?${name}=1`), name).toBe(route);
  });

  it("knows every per-request page that reads the address", () => {
    const pages = fs
      .readdirSync(path.join(process.cwd(), "app/[lang]"), { recursive: true, encoding: "utf8" })
      .filter((file) => /^(shop|blog|faq|appointments)\/.*\.tsx$/.test(file) && !/^shop\/(cart|checkout)\/|__tests__/.test(file))
      .map((file) => `app/[lang]/${file}`)
      .filter((file) => /\bsearchParams\b/.test(fs.readFileSync(path.join(process.cwd(), file), "utf8")));
    expect(pages.sort()).toEqual([
      "app/[lang]/appointments/booking/page.tsx",
      "app/[lang]/appointments/confirmed/page.tsx",
      "app/[lang]/appointments/home-visit/confirmed/page.tsx",
      "app/[lang]/blog/(index)/filtered/page.tsx",
      "app/[lang]/faq/question/page.tsx",
      "app/[lang]/shop/(index)/@count/filtered/page.tsx",
      "app/[lang]/shop/(index)/filtered/page.tsx",
      "app/[lang]/shop/[slug]/variant/page.tsx",
    ]);
  });
});
