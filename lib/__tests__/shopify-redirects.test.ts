import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";
import { blogSlugFate } from "@/lib/blog-redirects";
import { shopifyRedirect } from "@/lib/shopify-redirects";

vi.mock("@/lib/supabase/middleware", () => ({ refreshSupabaseSession: vi.fn(async () => undefined) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));

const { proxy } = await import("@/proxy");

type Row = { old: string; status: 301 | 302 | null; to: string };
const MAP: Row[] = JSON.parse(readFileSync("lib/__fixtures__/shopify-redirect-map.json", "utf8"));

const WWW = "https://www.mpillow.com";
const CUSTOM = "https://custom.mpillow.com";
const event = { waitUntil: () => undefined } as unknown as NextFetchEvent;

async function hit(url: string, site: string, init: { method?: string; headers?: Record<string, string> } = {}) {
  process.env.NEXT_PUBLIC_SITE_URL = site;
  return proxy(new NextRequest(url, { method: init.method ?? "GET", headers: { "accept-language": "en-US", ...init.headers } }), event);
}

afterEach(() => {
  delete process.env.NEXT_PUBLIC_SITE_URL;
});

describe("the approved redirect map, after the switch", () => {
  it("has all 215 rows", () => {
    expect(MAP).toHaveLength(215);
  });

  it.each(MAP.filter((r) => r.status !== null).map((r) => [r.old, r] as const))(
    "%s",
    async (_, row) => {
      const res = await hit(`${WWW}${row.old}`, WWW);
      expect(res.status).toBe(row.status);
      expect(res.headers.get("location")).toBe(`${WWW}${row.to}`);
    },
  );

  it("sends the home address straight to the English home page, permanently", async () => {
    const res = await hit(`${WWW}/`, WWW);
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`${WWW}/en-sg`);
  });
});

describe("before the switch", () => {
  it("answers every old address on custom.mpillow.com, so it can be tested there now", async () => {
    for (const row of MAP.filter((r) => r.status !== null)) {
      const res = await hit(`${CUSTOM}${row.old}`, CUSTOM);
      expect([row.old, res.status, res.headers.get("location")]).toEqual([row.old, row.status, `${CUSTOM}${row.to}`]);
    }
  });

  it("keeps custom.mpillow.com where it is", async () => {
    expect((await hit(`${CUSTOM}/en-sg/shop`, CUSTOM)).status).toBe(200);
  });

  it("never sends www.mpillow.com away, so the DNS can move first", async () => {
    expect((await hit(`${WWW}/en-sg/shop`, CUSTOM)).status).toBe(200);
  });

  it("stays on a preview's own host", async () => {
    const res = await hit("https://mp-inv-git-x.vercel.app/pages/contact", CUSTOM);
    expect(res.headers.get("location")).toBe("https://mp-inv-git-x.vercel.app/en-sg/support");
  });
});

describe("the move to www.mpillow.com", () => {
  it("sends custom., work. and the bare domain to the same address on www, query and all", async () => {
    for (const from of [CUSTOM, "https://work.mpillow.com", "https://mpillow.com"]) {
      const res = await hit(`${from}/en-sg/shop/checkout/confirmation?session_id=cs_test_1`, WWW);
      expect(res.status).toBe(301);
      expect(res.headers.get("location")).toBe(`${WWW}/en-sg/shop/checkout/confirmation?session_id=cs_test_1`);
    }
  });

  it("goes straight to the new page from an old address on another host: one hop", async () => {
    const res = await hit("https://mpillow.com/products/linen-case?variant=123&utm_source=ig", WWW);
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`${WWW}/en-sg/shop/natural-white-linen-pillow-case?utm_source=ig`);
  });

  it("leaves the API on custom.mpillow.com, for webhooks", async () => {
    const res = await hit(`${CUSTOM}/api/stripe/webhook`, WWW, { method: "POST" });
    expect(res.headers.get("location")).toBeNull();
  });

  it("keeps a write's method", async () => {
    expect((await hit(`${CUSTOM}/en-sg/settings`, WWW, { method: "POST" })).status).toBe(308);
  });

  it("lets browsers re-check within the hour, in case the switch is rolled back", async () => {
    expect((await hit(`${CUSTOM}/en-sg`, WWW)).headers.get("cache-control")).toBe("max-age=3600");
    expect((await hit(`${WWW}/pages/contact`, WWW)).headers.get("cache-control")).toBe("max-age=3600");
  });
});

describe("pattern rules", () => {
  const to = (path: string) => {
    const r = shopifyRedirect(path);
    return r && "to" in r ? [r.status, r.to] : r?.status ?? null;
  };

  it("matches trailing slashes and upper case in the same hop", () => {
    expect(to("/Pages/Contact/")).toEqual([301, "/en-sg/support"]);
  });

  it("treats a product inside a collection as the product", () => {
    expect(to("/collections/all/products/linen-case")).toEqual([301, "/en-sg/shop/natural-white-linen-pillow-case"]);
  });

  it("leaves an address nobody mapped to answer 404, never the shop or the home page (PRD-seo-post-launch C04)", () => {
    for (const path of ["/products/discontinued-thing", "/collections/sale", "/pages/old-promo", "/policies/legal-notice", "/apps/reviews"]) {
      expect([path, to(path)]).toEqual([path, null]);
    }
    expect(to("/collections")).toEqual([301, "/en-sg/shop"]);
    expect(to("/collections/all")).toEqual([301, "/en-sg/shop"]);
  });

  it("reads an address under Shopify's own /en-sg market prefix as the same old address", () => {
    expect(to("/en-sg/products/linen-case")).toEqual([301, "/en-sg/shop/natural-white-linen-pillow-case"]);
    expect(to("/en-sg/blogs/news")).toEqual([301, "/en-sg/blog"]);
    expect(to("/en-sg/blog")).toBeNull();
  });

  it("resolves a blog post's consolidation in the same hop, under any blog", () => {
    expect(to("/blogs/news/is-a-memory-foam-pillow-ideal")).toEqual([301, "/en-sg/blog/how-to-choose-the-best-pillow-in-singapore"]);
    expect(to("/blogs/mpillow-blogs/why-are-you-yawning-so-much")).toEqual([301, "/en-sg"]);
    expect(to("/blogs/mpillow-blogs/tagged/neck-pillow")).toEqual([301, "/en-sg/blog"]);
  });

  it("sends Shopify's own sitemaps to this site's, answers 410 for feeds, and nothing for this site's own", () => {
    expect(to("/sitemap_products_1.xml")).toEqual([301, "/sitemap.xml"]);
    expect(to("/products/linen-case.json")).toBe(410);
    expect(to("/blogs/mpillow-blogs.atom")).toBe(410);
    expect(to("/sitemap.xml")).toBeNull();
    expect(to("/robots.txt")).toBeNull();
  });

  it("sends a cart, checkout or order-status link to the account with a 302", () => {
    expect(to("/8579743840/orders/abc123/authenticate")).toEqual([302, "/en-sg/account"]);
    expect(to("/checkouts/cn/abc")).toEqual([302, "/en-sg/account"]);
    expect(to("/account/register")).toEqual([302, "/en-sg/account"]);
    expect(to("/cart/add")).toEqual([302, "/en-sg/shop/cart"]);
  });

  it("leaves this site's own addresses alone", () => {
    for (const path of ["/", "/en-sg/shop", "/en-sg/blog/x", "/account", "/account/orders", "/r/review", "/llms.txt"]) {
      expect(shopifyRedirect(path)).toBeNull();
    }
  });
});

describe("every destination exists", () => {
  const pages = new Set(MAP.map((r) => r.to.split("?")[0]));

  it("is a live blog post, not one that redirects again", () => {
    for (const page of pages) {
      const slug = page.match(/^\/en-sg\/blog\/(.+)$/)?.[1];
      if (!slug) continue;
      expect([slug, existsSync(`data/blogs/${slug}.mdx`), blogSlugFate(slug)]).toEqual([slug, true, null]);
    }
  });

  it("is a page of this site", () => {
    for (const page of pages) {
      const first = page.match(/^\/en-sg\/([^/]+)/)?.[1];
      if (!first || first === "blog" || first === "shop") continue;
      expect([page, existsSync(`app/[lang]/${first}`)]).toEqual([page, true]);
    }
  });
});

describe("addresses Search Console reported after the switch", () => {
  const REPORTED: [old: string, to: string][] = [
    ["/products/basic-mpillow", "/en-sg/mp-basic"],
    ["/products/cervical-neck-support", "/en-sg/mpillow-premium"],
    ["/products/linen-natural-case", "/en-sg/shop/natural-white-linen-pillow-case"],
    ["/products/singapore-batik-covers", "/en-sg/shop/deep-blue-batik-cover"],
    ["/products/ultra-hygienic-bolster", "/en-sg/mbolster-config"],
  ];
  const handle = (old: string) => old.slice("/products/".length);

  it.each(REPORTED)("%s goes to %s", (old, to) => {
    expect(shopifyRedirect(old)).toEqual({ status: 301, to });
    expect(shopifyRedirect(`/collections/all/products/${handle(old)}`)).toEqual({ status: 301, to });
    expect(shopifyRedirect(`${old.toUpperCase()}/`)).toEqual({ status: 301, to });
    expect(shopifyRedirect(`/Collections/Pillows/Products/${handle(old).toUpperCase()}/`)).toEqual({ status: 301, to });
  });

  it.each([
    ["/products/ultra-hygienic-bolster?variant=42864571515058&country=SG&currency=SGD&utm_source=google", "/en-sg/mbolster-config?utm_source=google"],
    ["/products/singapore-batik-covers?pr_prod_strat=copurchase&pr_rec_pid=1&pr_seq=uniform", "/en-sg/shop/deep-blue-batik-cover"],
    ["/collections/all/products/basic-mpillow?variant=1&utm_source=gsc&utm_medium=organic", "/en-sg/mp-basic?utm_source=gsc&utm_medium=organic"],
    ["/products/mpillow-cover-sheet?variant=45543774355634&country=SG&currency=SGD", "/en-sg/shop/satin-white-cover"],
  ])("drops Shopify's parameters from %s and keeps the campaign's", async (old, to) => {
    const res = await hit(`${WWW}${old}`, WWW);
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`${WWW}${to}`);
  });

  it("leaves the shop as the landing for what the owner sent there", () => {
    for (const old of [
      "/products/bolster-case-and-protector",
      "/products/mpillow-vacuum-storage-bag-travel-smart-sleep-better-anywhere",
      "/products/translucent-waterproof-bag",
    ]) {
      expect([old, shopifyRedirect(old)]).toEqual([old, { status: 301, to: "/en-sg/shop" }]);
    }
  });

  it("sends the old gift voucher to the voucher page", () => {
    expect(shopifyRedirect("/products/mpillow-gift-voucher")).toEqual({ status: 301, to: "/en-sg/shop/voucher" });
  });

  it("adds only addresses the approved map leaves undecided", () => {
    for (const [old] of REPORTED) {
      expect([old, MAP.some((r) => r.old === old)]).toEqual([old, false]);
    }
  });

  it("keeps the moved table in alphabetical order", () => {
    const source = readFileSync("lib/shopify-redirects.ts", "utf8");
    const start = source.indexOf("const MOVED");
    const keys = [...source.slice(start, source.indexOf("};", start)).matchAll(/^ {2}"([^"]+)":/gm)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(80);
    expect(keys).toEqual([...keys].sort());
  });
});

describe("addresses in the 42metrics map that ended in a 404 on 18 Dec 2026", () => {
  const ENDED_IN_404: [old: string, to: string][] = [
    ["/products/services", "/en-sg/appointments?type=customisation"],
    ["/products/deep-blue-linen-case", "/en-sg/shop/deep-blue-linen-pillow-case"],
    ["/collections/accessories/products/dark-linen-case", "/en-sg/shop/deep-blue-linen-pillow-case"],
    ["/products/dark-linen-case", "/en-sg/shop/deep-blue-linen-pillow-case"],
    ["/products/black-friday-limited-gift-sales", "/en-sg/shop"],
    ["/products/cervical-neck-supportspa", "/en-sg/mpillow-premium"],
    ["/collections/all/pillow", "/en-sg/mp-config"],
    ["/collections/pillows/pillow", "/en-sg/mp-config"],
    ["/pages/contact-us", "/en-sg/support"],
    ["/pages", "/en-sg"],
    ["/blogs/mpillow-blogs/articles", "/en-sg/blog"],
    [
      "/blogs/mpillow-blogs/the-roi-of-sleep-how-an-ergonomic-pillow-reduces-pain-and-increases-",
      "/en-sg/blog/ergonomic-pillow-vs-regular-pillow-is-it-worth-the-investment",
    ],
    [
      "/blogs/mpillow-blogs/the-complete-guideto-choosing-the-right-bolster-in-singapore",
      "/en-sg/blog/the-complete-guide-to-choosing-the-right-bolster-in-singapore",
    ],
  ];

  it.each(ENDED_IN_404)("%s goes to %s in one hop", async (old, to) => {
    expect(shopifyRedirect(old)).toEqual({ status: 301, to });
    expect(shopifyRedirect(`${old.toUpperCase()}/`)).toEqual({ status: 301, to });
    const res = await hit(`${WWW}${old}`, WWW);
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`${WWW}${to}`);
  });

  it("sends the cut-off article address where the full one goes", () => {
    expect(shopifyRedirect("/blogs/mpillow-blogs/the-roi-of-sleep-how-an-ergonomic-pillow-reduces-pain-and-increases-")).toEqual(
      shopifyRedirect("/blogs/mpillow-blogs/the-roi-of-sleep-how-an-ergonomic-pillow-reduces-pain-and-increases-productivity"),
    );
  });

  it("lands on a live post or a page of this site", () => {
    for (const [old, to] of ENDED_IN_404) {
      const page = to.split("?")[0];
      const slug = page.match(/^\/en-sg\/blog\/(.+)$/)?.[1];
      const first = page.match(/^\/en-sg\/([^/]+)/)?.[1];
      const exists = slug ? existsSync(`data/blogs/${slug}.mdx`) && blogSlugFate(slug) === null : !first || existsSync(`app/[lang]/${first}`);
      expect([old, exists]).toEqual([old, true]);
    }
  });
});

describe("the Cervical Neck Support's product page, now that it is not sold on its own", () => {
  const LONG = "max-age=3600";

  it.each([
    ["/en-sg/shop/cervical-neck-support", "/en-sg/mpillow-premium"],
    ["/zh-sg/shop/cervical-neck-support", "/zh-sg/mpillow-premium"],
    ["/en-sg/shop/cervical-neck-support?utm_source=ig", "/en-sg/mpillow-premium?utm_source=ig"],
  ])("%s goes to Premium for good, in one hop", async (from, to) => {
    const res = await hit(`${WWW}${from}`, WWW);
    expect([res.status, res.headers.get("location"), res.headers.get("cache-control")]).toEqual([301, `${WWW}${to}`, LONG]);
    expect((await hit(`${WWW}${to}`, WWW)).status).toBe(200);
  });

  it("takes one hop from another of our hosts, and from an address with no language", async () => {
    for (const from of [`${CUSTOM}/zh-sg/shop/cervical-neck-support`, `${WWW}/shop/cervical-neck-support`]) {
      const res = await hit(from, WWW, { headers: { cookie: "mp_lang=zh-CN" } });
      expect([from, res.headers.get("location")]).toEqual([from, `${WWW}/zh-sg/mpillow-premium`]);
    }
  });

  it.each(["/products/cervical-neck-support", "/products/cervical-neck-supportspa", "/products/neck-support-insert"])(
    "%s, an old Shopify address, takes one hop",
    async (old) => {
      const res = await hit(`${WWW}${old}`, WWW);
      expect([res.status, res.headers.get("location")]).toEqual([301, `${WWW}/en-sg/mpillow-premium`]);
      expect((await hit(`${WWW}/en-sg/mpillow-premium`, WWW)).status).toBe(200);
    },
  );

  it("leaves other shop pages where they are", async () => {
    expect((await hit(`${WWW}/en-sg/shop/ear-comfort-pad`, WWW)).status).toBe(200);
  });
});
