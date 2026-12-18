import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("@/lib/shop/shipping-methods", () => ({ readShippingMethods: async () => [] }));

const { generateMetadata: countryMetadata } = await import("@/app/[lang]/country/page");
const { generateMetadata: mpBasicMetadata } = await import("@/app/[lang]/mp-basic/layout");
const { generateMetadata: mpConfigMetadata } = await import("@/app/[lang]/mp-config/layout");

const ORIGIN = "https://custom.mpillow.com";
const params = (lang: string) => Promise.resolve({ lang });

describe("route metadata", () => {
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SITE_URL", ORIGIN));
  afterEach(() => vi.unstubAllEnvs());

  it("the country picker is noindex, follow with a canonical that drops ?from=", async () => {
    const meta = await countryMetadata({ params: params("zh-CN"), searchParams: Promise.resolve({ from: "/shop" }) });
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(meta.alternates?.canonical).toBe(`${ORIGIN}/zh-sg/country`);
  });

  it("/mp-basic canonicalises to /mp-config with no hreflang, keeping mp-config's title", async () => {
    const [basic, config] = await Promise.all([
      mpBasicMetadata({ params: params("en-US"), children: null }),
      mpConfigMetadata({ params: params("en-US"), children: null }),
    ]);
    expect(basic.alternates).toEqual({ canonical: `${ORIGIN}/en-sg/mp-config` });
    expect(basic.title).toBe(config.title);
    expect(config.alternates?.languages).toBeDefined();
  });
});
