import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ getProducts: vi.fn(), getBlogPostsFromDb: vi.fn(), loadHomeVisitOffer: vi.fn() }));
vi.mock("@/lib/ecommerce/products", () => ({ getProducts: h.getProducts }));
vi.mock("@/lib/blogs", () => ({ getBlogPostsFromDb: h.getBlogPostsFromDb }));
vi.mock("@/lib/appointments/home-visit-offer", () => ({ loadHomeVisitOffer: h.loadHomeVisitOffer }));

import sitemap from "@/app/sitemap";

const ORIGIN = "https://custom.mpillow.com";

describe("sitemap", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", ORIGIN);
    h.loadHomeVisitOffer.mockResolvedValue({ enabled: false });
    h.getProducts.mockResolvedValue({ products: [{ slug: "satin-white-cover", updated_at: "2026-10-01" }], total: 1 });
    h.getBlogPostsFromDb.mockResolvedValue([
      { slug: "english-only", locales: ["en-US"], content_updated_at: null, published_at: "2026-09-01" },
    ]);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("lists each locale of a page as its own URL, naming every locale and x-default", async () => {
    const shop = (await sitemap()).filter((e) => e.url.endsWith("/shop"));
    expect(shop.map((e) => e.url)).toEqual([`${ORIGIN}/en-sg/shop`, `${ORIGIN}/zh-sg/shop`]);
    for (const e of shop) {
      expect(e.alternates?.languages).toEqual({
        "en-SG": `${ORIGIN}/en-sg/shop`,
        "zh-SG": `${ORIGIN}/zh-sg/shop`,
        "x-default": `${ORIGIN}/en-sg/shop`,
      });
    }
  });

  it("lists English-only pages and untranslated posts in English alone", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    for (const path of ["/privacy-policy", "/points", "/support", "/blog/english-only"]) {
      expect(urls).toContain(`${ORIGIN}/en-sg${path}`);
      expect(urls).not.toContain(`${ORIGIN}/zh-sg${path}`);
    }
  });

  it("lists shop products in every locale, and leaves the legacy builder out", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain(`${ORIGIN}/en-sg/shop/satin-white-cover`);
    expect(urls).toContain(`${ORIGIN}/zh-sg/shop/satin-white-cover`);
    expect(urls.some((u) => u.includes("/mp-maker"))).toBe(false);
  });

  it("lists the home fitting page only while home visits are on", async () => {
    const listed = async () => (await sitemap()).map((e) => e.url).filter((u) => u.endsWith("/home-fitting"));
    expect(await listed()).toEqual([]);
    h.loadHomeVisitOffer.mockResolvedValue({ enabled: true });
    expect(await listed()).toEqual([`${ORIGIN}/en-sg/home-fitting`, `${ORIGIN}/zh-sg/home-fitting`]);
  });

  it("lists each Learn more page in both languages, products and the size guide above the ambassadors", async () => {
    const all = await sitemap();
    const want: [string, number][] = [
      ["/mpillow-basic", 0.8],
      ["/mpillow-premium", 0.8],
      ["/bolster", 0.8],
      ["/guides/pillow-size", 0.8],
      ["/ambassadors", 0.3],
    ];
    for (const [path, priority] of want) {
      for (const segment of ["en-sg", "zh-sg"]) {
        const entry = all.find((e) => e.url === `${ORIGIN}/${segment}${path}`);
        expect(entry, `${segment}${path}`).toBeDefined();
        expect(entry?.priority).toBe(priority);
      }
    }
  });
});
