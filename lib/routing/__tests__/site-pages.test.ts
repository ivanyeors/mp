import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isPerRequestRoute } from "../search-param-pages";
import { isSitePage, NOT_FOR_CUSTOMERS, SITE_PAGES } from "../site-pages";

const APP = path.join(process.cwd(), "app", "[lang]");

function pagesOnDisk(dir = APP): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name.startsWith("@") ? [] : pagesOnDisk(p);
    if (e.name !== "page.tsx") return [];
    const route = path.relative(APP, path.dirname(p)).split(path.sep).filter((s) => s && !/^\(.*\)$/.test(s));
    return [`/${route.join("/")}`];
  });
}

describe("the site's pages", () => {
  const onDisk = pagesOnDisk();
  const forCustomers = onDisk.filter((r) => r !== "/[...rest]" && !isPerRequestRoute(r) && !NOT_FOR_CUSTOMERS.some((n) => r === n || r.startsWith(`${n}/`)));

  it("are every page under app/[lang] that is not the Admin Panel's", () => {
    expect([...SITE_PAGES].sort()).toEqual(forCustomers.sort());
  });

  it("match a path with or without its locale, a dynamic segment by any one segment", () => {
    for (const p of ["/", "/en-sg", "/zh-sg/shop", "/shop/", "/en-sg/shop/fibrecool-cover", "/blog/sleep-tips", "/faq", "/account/orders/MP1042"]) {
      expect(isSitePage(p), p).toBe(true);
    }
    for (const p of ["/nope", "/shop/a/b", "/en-sg/settings/campaigns", "/settings", "/page-builder-preview", "/r/review", "/api/email/unsubscribe", "/favicon.ico"]) {
      expect(isSitePage(p), p).toBe(false);
    }
  });
});
