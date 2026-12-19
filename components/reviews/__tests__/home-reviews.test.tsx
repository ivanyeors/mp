import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { enUS } from "@/lib/i18n/messages/en-US";
import { I18nMessagesProvider } from "@/lib/i18n/messages/provider";
import type { Row } from "@/lib/reviews/__tests__/fake-supabase";
import type { LandingSection } from "@/lib/types/landing-sections";

const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]> }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { createFakeSupabase } = await import("@/lib/reviews/__tests__/fake-supabase");
  return { supabaseAdmin: () => createFakeSupabase(db.tables) };
});
vi.mock("@/lib/google/places-reviews", () => ({
  getGooglePlaceTestimonials: async () => [
    { quote: "Lovely shop on Google", name: "Google Person", title: "Google review", rating: 5 },
  ],
}));

const { StoriesSection } = await import("@/components/sections/stories-section");
const { PickMpillowSection } = await import("@/components/sections/landing/pick-mpillow-section");
const { ProductCardSection } = await import("@/components/sections/landing/product-card-section");

const PREMIUM = "00000000-0000-4000-8000-0000000000a1";
const BOLSTER = "00000000-0000-4000-8000-0000000000a3";

const review = (id: string, product: string, day: number, fields: Row = {}): Row => ({
  id,
  product_id: product,
  customer_id: "cust-x",
  order_id: null,
  author_name: `Reviewer ${id}`,
  rating: 4,
  title: null,
  body: `Words of ${id}`,
  status: "approved",
  store_reply: null,
  store_reply_at: null,
  created_at: `2026-12-${String(day).padStart(2, "0")}T04:00:00Z`,
  ...fields,
});

beforeEach(() => {
  db.tables = {
    products: [
      { id: PREMIUM, slug: "mpillow-premium" },
      { id: BOLSTER, slug: "mbolster" },
    ],
    product_reviews: [
      review("newest-pending", PREMIUM, 15, { status: "pending" }),
      review("bolster", BOLSTER, 14, { rating: 2 }),
      review("buyer", PREMIUM, 13, { customer_id: "cust-buyer", order_id: "order-1", rating: 5 }),
      review("no-text", PREMIUM, 12, { body: null, title: "Title only" }),
      review("third", PREMIUM, 11),
      review("fourth", PREMIUM, 10),
    ],
    customer_purchase_lines: [
      { customer_id: "cust-buyer", order_id: "order-1", product_type: "pillow", tier: "premium", size: "L" },
    ],
  };
});

const storiesHtml = async () =>
  renderToString(await StoriesSection({ title: "Stories", subtitle: "Sub", locale: "en-US" }));
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the home page's stories section", () => {
  it("leads with the three newest approved reviews with text, ahead of the Google ones", async () => {
    const html = await storiesHtml();
    const body = text(html);
    const order = ["Words of bolster", "Words of buyer", "Words of third", "Lovely shop on Google"].map((s) => body.indexOf(s));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    for (const left of ["newest-pending", "Title only", "Words of fourth"]) expect(body).not.toContain(left);
  });

  it("names the product, reads out the stars, dates it, says verified, and links to the product's reviews", async () => {
    const html = await storiesHtml();
    expect(html).toMatch(/<p class="[^"]*uppercase[^"]*">Mbolster<\/p>/);
    expect(html).toMatch(/<p class="[^"]*uppercase[^"]*">Premium Mpillow<\/p>/);
    expect(html).toContain('<span class="sr-only">2 out of 5 stars</span>');
    expect(text(html)).toContain("Reviewer buyer · 13 Dec 2026");
    expect(text(html)).toContain("Verified purchase · Size L");
    expect(html).toMatch(/<a [^>]*href="\/en-sg\/mpillow-premium#reviews"[^>]*>Read reviews of the Premium Mpillow<\/a>/);
    expect(html).toMatch(/<a [^>]*href="\/en-sg\/bolster#reviews"[^>]*>Read reviews of the Mbolster<\/a>/);
  });

  it("is just the Google reviews when no shop review can be read", async () => {
    db.tables.product_reviews = [];
    const html = await storiesHtml();
    expect(html).not.toContain("#reviews");
    expect(text(html)).toContain("Lovely shop on Google");
  });
});

describe("the home page's rating badges", () => {
  const section = (slug: string, section_type: string) =>
    ({ id: slug, slug, section_type, position: 0, visible: true, content: {}, created_at: "", updated_at: "" }) as unknown as LandingSection;
  const images = new Proxy({} as Record<string, string>, { get: () => "/sample.jpg" });

  it("link each product's rating to its reviews, with a sentence for screen readers", () => {
    const html = renderToString(
      <I18nMessagesProvider locale="en-US" messages={enUS}>
        <PickMpillowSection
          section={section("pick", "pick_your_mpillow")}
          messages={enUS}
          locale="en-US"
          images={images}
          prices={{ basicXsFromPrice: "$1", premiumXsFromPrice: "$2" }}
          ratings={{ basic: { average: 4.5, count: 2 }, premium: { average: 4, count: 7 } }}
        />
        <ProductCardSection
          section={section("mbolster", "product_card")}
          messages={enUS}
          locale="en-US"
          images={images}
          prices={{ bolsterFromPrice: "$3" }}
          bolsterRating={{ average: 5, count: 1 }}
        />
      </I18nMessagesProvider>,
    );
    expect(html).toMatch(/<a [^>]*href="\/en-sg\/mpillow-basic#reviews"[\s\S]*?Rated 4.5 out of 5 from 2 reviews/);
    expect(html).toMatch(/<a [^>]*href="\/en-sg\/mpillow-premium#reviews"[\s\S]*?Rated 4.0 out of 5 from 7 reviews/);
    expect(html).toMatch(/<a [^>]*href="\/en-sg\/bolster#reviews"[\s\S]*?Rated 5.0 out of 5 from 1 review</);
  });
});
