import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Row } from "@/lib/reviews/__tests__/fake-supabase";
import { getMessages } from "@/lib/i18n/messages";
import { I18nMessagesProvider } from "@/lib/i18n/messages/provider";
import type { Locale } from "@/lib/i18n/locales";
import { DEFAULT_SERVICE_COPY_VALUES } from "@/lib/pricing/service-copy";

const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, broken: null as string | null }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/mpillow-premium",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { createFakeSupabase: fake } = await import("@/lib/reviews/__tests__/fake-supabase");
  return {
    supabaseAdmin: () => {
      const client = fake(db.tables);
      return {
        from: (table: string) => {
          if (table === db.broken) throw new Error(`relation "${table}" is unreachable`);
          return client.from(table);
        },
      };
    },
  };
});
vi.mock("@/lib/pricing/service-copy", async (actual) => ({
  ...(await actual<typeof import("@/lib/pricing/service-copy")>()),
  loadServiceCopyValues: async () => DEFAULT_SERVICE_COPY_VALUES,
}));

const { LearnPage } = await import("@/components/learn-pages/learn-page");

const PREMIUM = "00000000-0000-4000-8000-0000000000a1";
const BASIC = "00000000-0000-4000-8000-0000000000a2";
const BOLSTER = "00000000-0000-4000-8000-0000000000a3";
const BUYER = "cust-buyer-secret";
const ORDER = "order-secret";

const review = (id: string, product: string, rating: number, day: number, fields: Row = {}): Row => ({
  id,
  product_id: product,
  customer_id: "cust-someone-secret",
  order_id: null,
  author_name: `Reviewer ${id}`,
  rating,
  title: `Title ${id}`,
  body: `Body ${id}`,
  status: "approved",
  store_reply: null,
  store_reply_at: null,
  store_reply_by_name: "Staff Name Secret",
  created_at: `2026-12-${String(day).padStart(2, "0")}T04:00:00Z`,
  ...fields,
});

beforeEach(() => {
  db.broken = null;
  db.tables = {
    products: [
      { id: PREMIUM, slug: "mpillow-premium" },
      { id: BASIC, slug: "mpillow-basic" },
      { id: BOLSTER, slug: "mbolster" },
    ],
    product_reviews: [
      review("p1", PREMIUM, 5, 10, { customer_id: BUYER, order_id: ORDER, store_reply: "Thank you!", store_reply_at: "2026-12-11T00:00:00Z" }),
      review("p2", PREMIUM, 4, 9),
      review("p3", PREMIUM, 5, 8),
      review("p4", PREMIUM, 3, 7),
      review("p5", PREMIUM, 5, 6),
      review("p6", PREMIUM, 4, 5),
      review("p7", PREMIUM, 2, 4),
      review("pending", PREMIUM, 1, 12, { status: "pending", body: "Waiting for staff" }),
      review("rejected", PREMIUM, 1, 12, { status: "rejected", body: "Turned down" }),
      review("b1", BASIC, 4, 3),
      review("b2", BASIC, 5, 2),
    ],
    customer_purchase_lines: [
      { customer_id: BUYER, order_id: ORDER, product_type: "pillow", tier: "premium", size: "M", paid_at: "2026-11-01T00:00:00Z" },
    ],
  };
});

async function learnHtml(page: "premium-mpillow" | "basic-mpillow" | "mbolster" | "size-matters", locale: Locale = "en-US") {
  return renderToString(
    <I18nMessagesProvider locale={locale} messages={getMessages(locale)}>
      {await LearnPage({ page, locale, actions: { primary: { href: "/mp-config", label: "Customise" } } })}
    </I18nMessagesProvider>,
  );
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const reviewSection = (html: string) => html.slice(html.indexOf('id="reviews"'), html.indexOf("<footer"));

describe("reviews on the Premium Mpillow page", () => {
  it("puts a rating summary under the lede that links to #reviews and reads as a sentence", async () => {
    const html = await learnHtml("premium-mpillow");
    const header = html.slice(0, html.indexOf("</header>"));
    expect(header).toMatch(/<a [^>]*href="#reviews"/);
    expect(text(header)).toContain("4.0 · 7 reviews");
    expect(header).toContain('<span class="sr-only">Rated 4.0 out of 5 from 7 reviews</span>');
  });

  it("shows the five newest approved reviews, the rest behind a real Show all control, and never a pending or rejected one", async () => {
    const html = await learnHtml("premium-mpillow");
    const section = reviewSection(html);
    expect(section).toContain('aria-labelledby="reviews-title"');
    expect(section).toContain('data-typography-scope="app"');
    const [shown, hidden] = section.split("<details");
    for (const id of ["p1", "p2", "p3", "p4", "p5"]) expect(shown).toContain(`Body ${id}`);
    for (const id of ["p6", "p7"]) {
      expect(shown).not.toContain(`Body ${id}`);
      expect(hidden).toContain(`Body ${id}`);
    }
    expect(hidden).toMatch(/<summary[^>]*>.*Show all 7 reviews/);
    expect(html).not.toContain("Waiting for staff");
    expect(html).not.toContain("Turned down");
  });

  it("gives every star rating a text equivalent and hides the icons", async () => {
    const section = reviewSection(await learnHtml("premium-mpillow"));
    expect(section).toContain('<span class="sr-only">5 out of 5 stars</span>');
    expect(section).toContain('<span class="sr-only">2 out of 5 stars</span>');
    expect(section).toMatch(/<div class="flex items-center gap-0.5 " aria-hidden="true"><svg[^>]*lucide-star/);
  });

  it("shows the distribution from five reviews, the checked line, verified purchase with size, and our reply", async () => {
    const section = text(reviewSection(await learnHtml("premium-mpillow")));
    expect(section).toContain("5 stars 3");
    expect(section).toContain("2 stars 1");
    expect(section).toContain("1 star 0");
    expect(section).toContain("Every review is checked by our team before it shows.");
    expect(section).toContain("Verified purchase · Size M");
    expect(section).toContain("Reply from Mpillow");
    expect(section).toContain("Thank you!");
  });

  it("puts the review form under the list at #write-review", async () => {
    const section = reviewSection(await learnHtml("premium-mpillow"));
    expect(section.indexOf('id="write-review"')).toBeGreaterThan(section.indexOf("Body p7"));
    expect(section).toMatch(/<a [^>]*href="#write-review"/);
  });

  it("never puts a customer id, order id or staff name in the page", async () => {
    const html = await learnHtml("premium-mpillow");
    expect(html).not.toMatch(/cust-buyer-secret|cust-someone-secret|order-secret|Staff Name Secret/);
  });

  it("speaks Chinese on the Chinese page", async () => {
    const section = text(reviewSection(await learnHtml("premium-mpillow", "zh-CN")));
    expect(section).toContain("顾客评价");
    expect(section).toContain("查看全部 7 条评价");
    expect(section).toContain("已验证购买 · 尺寸 M");
  });
});

describe("reviews on the other product pages", () => {
  it("Basic Mpillow, with under five reviews, has no distribution and no Show all", async () => {
    const html = await learnHtml("basic-mpillow");
    const section = reviewSection(html);
    expect(text(section)).toContain("Body b1");
    expect(section).not.toContain("Rating breakdown");
    expect(section).not.toContain("<details");
    expect(text(html.slice(0, html.indexOf("</header>")))).toContain("4.5 · 2 reviews");
  });

  it("Mbolster with none says so, offers the form, has no summary, and no longer carries the fixed review card", async () => {
    const html = await learnHtml("mbolster");
    expect(html.slice(0, html.indexOf("</header>"))).not.toContain('href="#reviews"');
    const section = text(reviewSection(html));
    expect(section).toContain("No reviews yet");
    expect(section).toContain("Be the first to review the Mbolster.");
    expect(reviewSection(html)).toContain('id="write-review"');
    expect(reviewSection(html)).not.toContain('href="#write-review"');
    for (const fixed of ["My daughter loves the bolster", "Based on 1 review", "1 review"]) {
      expect(html).not.toContain(fixed);
    }
  });

  it("a page that is not a product has no reviews at all", async () => {
    const html = await learnHtml("size-matters");
    expect(html).not.toContain('id="reviews"');
    expect(html).not.toContain('href="#reviews"');
  });

  it("a failed read leaves the page up without the reviews", async () => {
    db.broken = "customer_purchase_lines";
    db.tables.product_reviews = [review("p1", PREMIUM, 5, 10, { customer_id: BUYER, order_id: ORDER })];
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const html = await learnHtml("premium-mpillow");
    expect(html).toContain("<h1");
    expect(html).not.toContain('id="reviews"');
    expect(logged).toHaveBeenCalledWith("[learn-page] reviews read failed", expect.stringContaining("unreachable"));
    logged.mockRestore();
  });
});
