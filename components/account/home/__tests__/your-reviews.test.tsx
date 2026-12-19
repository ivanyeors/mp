import { renderToStaticMarkup } from "react-dom/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { OwnPillowView } from "@/lib/customer-pillow/view";
import { loadHomeReviews } from "@/lib/account-home/reviews";
import type { HomePerson } from "@/lib/account-home/tiles";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { YourReviews, yourReviewsSlot } from "../your-reviews";

vi.mock("@/app/[lang]/account/activity-actions", () => ({ claimGoogleReview: vi.fn() }));

const ME = "c-me";
const PREMIUM = "p-premium";
const BASIC = "p-basic";
const BOLSTER = "p-bolster";
const GOOGLE = "https://g.page/r/CfdGhvgB1hwUEBM/review";
const MUMS_WORDS = "Mum sleeps on her side and it stays the same height all night.";

type Over = { lines?: FakeDb[string]; reviews?: FakeDb[string]; ledger?: FakeDb[string]; claims?: FakeDb[string]; settings?: Record<string, string> };

function db(over: Over = {}): FakeDb {
  const settings: Record<string, string> = {
    points_enabled: "true",
    points_launch_at: "2026-01-01T00:00:00+08:00",
    points_review: "100",
    points_google_review: "50",
    google_review_url: GOOGLE,
    ...over.settings,
  };
  return {
    products: [
      { id: PREMIUM, slug: "mpillow-premium" },
      { id: BASIC, slug: "mpillow-basic" },
      { id: BOLSTER, slug: "mbolster" },
    ],
    customer_purchase_lines: over.lines ?? [{ customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-1" }],
    product_reviews: over.reviews ?? [review(BASIC, "pending", 4)],
    points_ledger: over.ledger ?? [],
    google_review_claims: over.claims ?? [],
    site_settings: Object.entries(settings).map(([key, value]) => ({ key, value })),
  };
}

const BOUGHT_ON: Record<string, string> = { [BASIC]: "o-1", [PREMIUM]: "o-2", [BOLSTER]: "o-2" };

function review(productId: string, status: string, rating: number, createdAt = "2026-12-16T03:00:00.000Z", orderId: string | null = BOUGHT_ON[productId]) {
  return {
    id: `r-${productId}-${status}-${createdAt}`,
    customer_id: ME,
    product_id: productId,
    order_id: orderId,
    status,
    rating,
    title: null,
    body: MUMS_WORDS,
    created_at: createdAt,
  };
}

const admin = (d: FakeDb) => ({ ...fakeSupabaseAdmin(d), rpc: async () => ({ data: false, error: null }) }) as unknown as SupabaseClient;

const person = (name: string | null, tier: "basic" | "premium" | null, arrivedOn: string, bolster = false): HomePerson => ({
  key: name ?? "you",
  name,
  pillow: tier
    ? { view: { size: "S" } as OwnPillowView, product: tier === "basic" ? "Basic Mpillow" : "Premium Mpillow", tier, arrivedOn, orderNumber: "MP-1", orderItemId: null }
    : null,
  bolsters: bolster ? [{ key: "b-1#1", arrivedOn, orderNumber: "MP-1" }] : [],
});

const MUM = person("Mum", "basic", "2026-08-23");

async function render(over: Over = {}, people: HomePerson[] = [MUM]) {
  const reviews = await loadHomeReviews(admin(db(over)), ME);
  if (!reviews) return "";
  return renderToStaticMarkup(<YourReviews reviews={reviews} people={people} locale="en-US" />);
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const rows = (html: string) => [...html.matchAll(/data-review="([^"]+)" data-state="([^"]+)"/g)].map((m) => `${m[1]}:${m[2]}`);
const googleCards = (html: string) => [...html.matchAll(/data-google-step="(\w+)"/g)].map((m) => m[1]);
const points = (html: string) => text(html).match(/\+\d+[^·.]*/g) ?? [];
const listOnly = (html: string) => html.slice(0, html.indexOf("</ul>")).replace(/<div class="col-span-full lg:hidden">[\s\S]*?<\/section><\/div>/g, "");
const promised = (html: string) => text(listOnly(html)).match(/\+\d+ points( once checked)?/g) ?? [];
const earned = (html: string) => text(listOnly(html)).match(/\+\d+ earned/g) ?? [];

describe("Your reviews", () => {
  it("shows a Customer with a pending Basic review and nothing else bought one row, waiting, and the Google card", async () => {
    const html = await render();
    expect(rows(html)).toEqual(["mpillow-basic:pending"]);
    const t = text(html);
    expect(t).toContain("Basic Mpillow Waiting for our check");
    expect(t).toContain("Mum's pillow · sent Wed 16 Dec · usually checked within 2 days");
    expect(t).toContain("+100 points once checked");
    expect(googleCards(html)).toEqual(["offer", "offer"]);
    expect(t).toContain("For your Basic Mpillow review · sent Wed 16 Dec");
    expect(t).toContain("Share it on Google too");
    expect(t).toContain("Copy my review");
    expect(html).toContain(`href="${GOOGLE}"`);
    expect(t).toContain("I've posted it");
    expect(t).toContain("+50 once our team finds it on Google, whatever the stars. One Google review per account.");
    expect(t).toContain("Our team checks every review before it shows on the product page. Points land once it's checked, whatever the stars.");
  });

  it("puts the Google card beside the list on desktop and inside the review's row on the phone", async () => {
    const html = await render({
      lines: [
        { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-2" },
        { customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-1" },
      ],
    });
    const basicRow = html.slice(html.indexOf('data-review="mpillow-basic"'), html.indexOf("</li>", html.indexOf('data-review="mpillow-basic"')));
    const premiumRow = html.slice(html.indexOf('data-review="mpillow-premium"'), html.indexOf("</li>", html.indexOf('data-review="mpillow-premium"')));
    expect(basicRow).toContain('class="col-span-full lg:hidden"');
    expect(basicRow).toContain('id="google-step-phone"');
    expect(premiumRow).not.toContain("data-google-step");
    expect(html.slice(html.indexOf("</ul>"))).toContain('id="google-step-desktop"');
    expect(html).toMatch(/class="max-lg:hidden"><section aria-labelledby="google-step-desktop"/);
  });

  it("makes each Google button 44 px and full width on the phone", async () => {
    const html = await render();
    const card = html.slice(html.indexOf('id="google-step-phone"'));
    for (const label of ["Copy my review", "Open Google Maps", "I&#x27;ve posted it"]) {
      const at = card.indexOf(label);
      const tag = card.slice(card.lastIndexOf("<", card.lastIndexOf("<svg", at) - 1), at);
      expect(tag, label).toMatch(/max-lg:min-h-11 max-lg:w-full/);
    }
  });

  it.each([1, 5])("shows the Google card the same for a %i-star review", async (stars) => {
    const oneStar = await render({ reviews: [review(BASIC, "pending", 1)] });
    const html = await render({ reviews: [review(BASIC, "pending", stars)] });
    expect(googleCards(html)).toEqual(["offer", "offer"]);
    expect(html).toBe(oneStar);
    expect(text(html)).toContain("+50");
  });

  it("offers the Google step for an approved 1-star review as for a 5-star one", async () => {
    const low = await render({ reviews: [review(BASIC, "approved", 1)] });
    const high = await render({ reviews: [review(BASIC, "approved", 5)] });
    expect(googleCards(low)).toEqual(["offer", "offer"]);
    expect(low).toBe(high);
  });

  it("shows no points on the Google card when points_google_review is 0", async () => {
    const html = await render({ settings: { points_google_review: "0" } });
    const desktop = text(html.slice(html.indexOf('aria-labelledby="google-step-desktop"')));
    expect(googleCards(html)).toEqual(["offer", "offer"]);
    expect(desktop).not.toMatch(/\+\d/);
    expect(desktop).not.toContain("points");
    expect(text(html)).toContain("+100 points once checked");
  });

  it("promises no points on any row when points_review is 0", async () => {
    const html = await render(
      {
        settings: { points_review: "0" },
        lines: [
          { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-2" },
          { customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-1" },
          { customer_id: ME, product_type: "bolster", tier: null, order_id: "o-2" },
        ],
        reviews: [review(PREMIUM, "approved", 5, "2026-11-30T03:00:00.000Z"), review(BASIC, "pending", 3)],
        ledger: [{ customer_id: ME, kind: "review_checked", activity_key: PREMIUM, points: 100 }],
      },
      [person(null, "premium", "2026-11-20"), MUM],
    );
    expect(rows(html)).toEqual(["mpillow-premium:approved", "mpillow-basic:pending", "mbolster:none"]);
    expect(promised(html)).toEqual([]);
    expect(earned(html)).toEqual(["+100 earned"]);
    expect(text(html)).not.toContain("each");
    expect(text(html)).not.toContain("Points land once it's checked");
    expect(text(html)).toContain("+50");
  });

  it("shows nothing when Points is off", async () => {
    const html = await render({ settings: { points_enabled: "false" } });
    expect(points(html)).toEqual([]);
    expect(googleCards(html)).toEqual(["offer", "offer"]);
  });

  it("shows no +N earned and no offers on any row when Points is off, even for points already paid", async () => {
    const html = await render(
      {
        settings: { points_enabled: "false" },
        lines: [
          { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-2" },
          { customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-1" },
        ],
        reviews: [review(PREMIUM, "approved", 5, "2026-11-30T03:00:00.000Z"), review(BASIC, "pending", 4)],
        ledger: [{ customer_id: ME, kind: "review_checked", activity_key: PREMIUM, points: 100 }],
      },
      [person(null, "premium", "2026-11-20"), MUM],
    );
    expect(rows(html)).toEqual(["mpillow-premium:approved", "mpillow-basic:pending"]);
    expect(earned(html)).toEqual([]);
    expect(promised(html)).toEqual([]);
    expect(points(html)).toEqual([]);
  });

  it("gives a Customer already paid for Google no card", async () => {
    const html = await render({
      ledger: [{ customer_id: ME, kind: "google_review_linked", activity_key: "google", points: 50 }],
      claims: [{ customer_id: ME, claimed_at: "2026-12-17T03:00:00.000Z" }],
    });
    expect(rows(html)).toEqual(["mpillow-basic:pending"]);
    expect(googleCards(html)).toEqual([]);
    expect(text(html)).not.toContain("Google");
  });

  it("shows the thanks line in place of the card once the Customer said they posted it", async () => {
    const html = await render({ claims: [{ customer_id: ME, claimed_at: "2026-12-17T03:00:00.000Z" }] });
    expect(googleCards(html)).toEqual(["claimed", "claimed"]);
    expect(text(html)).toContain("Thanks. Points land once our team finds it on Google.");
    expect(text(html)).not.toContain("I've posted it");
  });

  it("offers no Google step without a review sent, or with only a rejected one", async () => {
    for (const reviews of [[], [review(BASIC, "rejected", 5)]]) {
      const html = await render({ reviews });
      expect(googleCards(html)).toEqual([]);
      expect(rows(html)[0]).toMatch(/^mpillow-basic:(none|rejected)$/);
      expect(text(html)).toContain("+100 points Write a review");
      expect(html).toContain('href="/en-sg/mpillow-basic#write-review"');
    }
  });

  it("offers no Google step when no Google review link is set, never a made-up one", async () => {
    for (const url of ["", "http://g.page/r/x/review", "g.page/r/x"]) {
      const html = await render({ settings: { google_review_url: url } });
      expect(googleCards(html)).toEqual([]);
      expect(html).not.toContain("g.page");
    }
  });

  it("puts the Google card on the newest review sent", async () => {
    const html = await render(
      {
        lines: [
          { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-2" },
          { customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-1" },
        ],
        reviews: [review(PREMIUM, "approved", 4, "2026-12-01T03:00:00.000Z"), review(BASIC, "pending", 4, "2026-12-16T03:00:00.000Z")],
      },
      [person(null, "premium", "2026-11-20"), MUM],
    );
    expect(text(html)).toContain("For your Basic Mpillow review · sent Wed 16 Dec");
    expect(text(html)).toContain("Premium Mpillow Shows on the Premium Mpillow page Your pillow View");
    expect(html).toContain('href="/en-sg/mpillow-premium#reviews"');
  });

  it("names whose each product is, and when it arrived, before it is reviewed", async () => {
    const html = await render(
      {
        lines: [
          { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-2" },
          { customer_id: ME, product_type: "bolster", tier: null, order_id: "o-2" },
        ],
        reviews: [],
      },
      [person(null, "premium", "2026-11-20"), person("Dad", null, "2026-11-20", true)],
    );
    const t = text(html);
    expect(t).toContain("Premium Mpillow Your pillow · delivered 20 Nov · not reviewed yet");
    expect(t).toContain("Mbolster Dad's bolster · delivered 20 Nov · not reviewed yet");
    expect(html).toContain('aria-label="Write a review of the Mbolster"');
    expect(html).toContain('href="/en-sg/bolster#write-review"');
  });

  it("is no tile at all for a Customer who bought none of the three, or when the read failed", async () => {
    expect(await loadHomeReviews(admin(db({ lines: [{ customer_id: ME, product_type: "accessory", tier: null, order_id: "o-1" }] })), ME)).toBeNull();
    expect(yourReviewsSlot(null, null, "en-US")).toBeNull();
  });

  describe("the points a row promises are points the review can still be paid", () => {
    const paidBasic = [{ customer_id: ME, kind: "review_checked", activity_key: BASIC, points: 100 }];

    it("promises nothing on a product already paid whose newest review is pending", async () => {
      const html = await render({
        reviews: [review(BASIC, "pending", 4, "2026-12-16T03:00:00.000Z"), review(BASIC, "approved", 5, "2026-10-01T03:00:00.000Z")],
        ledger: paidBasic,
      });
      expect(rows(html)).toEqual(["mpillow-basic:pending"]);
      expect(promised(html)).toEqual([]);
      expect(earned(html)).toEqual(["+100 earned"]);
    });

    it("promises nothing on a product already paid whose only review was rejected", async () => {
      const html = await render({ reviews: [review(BASIC, "rejected", 2)], ledger: paidBasic });
      expect(rows(html)).toEqual(["mpillow-basic:rejected"]);
      expect(text(html)).toContain("Write a review");
      expect(promised(html)).toEqual([]);
    });

    it("still promises points on a product not yet paid when another product was", async () => {
      const html = await render(
        {
          lines: [
            { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-2" },
            { customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-1" },
          ],
          reviews: [review(PREMIUM, "approved", 5, "2026-11-30T03:00:00.000Z")],
          ledger: [{ customer_id: ME, kind: "review_checked", activity_key: PREMIUM, points: 100 }],
        },
        [person(null, "premium", "2026-11-20"), MUM],
      );
      expect(promised(html)).toEqual(["+100 points"]);
      expect(earned(html)).toEqual(["+100 earned"]);
    });

    it("promises nothing once checked on a pending review with no order, or an order that did not buy it", async () => {
      for (const orderId of [null, "o-9"]) {
        const html = await render({
          lines: [
            { customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-1" },
            { customer_id: ME, product_type: "bolster", tier: null, order_id: "o-9" },
          ],
          reviews: [review(BASIC, "pending", 4, undefined, orderId)],
        });
        expect(rows(html), String(orderId)).toEqual(["mpillow-basic:pending", "mbolster:none"]);
        expect(promised(html), String(orderId)).toEqual(["+100 points"]);
        expect(text(listOnly(html)), String(orderId)).not.toContain("once checked");
      }
    });

    it("promises +100 once checked on a pending review tied to the order that bought it", async () => {
      expect(promised(await render({ reviews: [review(BASIC, "pending", 4, undefined, "o-1")] }))).toEqual(["+100 points once checked"]);
    });
  });

  it("shows an older approved review, not a newer rejected one, and offers the Google step for it", async () => {
    const html = await render({
      reviews: [review(BASIC, "rejected", 2, "2026-12-16T03:00:00.000Z"), review(BASIC, "approved", 4, "2026-12-01T03:00:00.000Z")],
    });
    expect(rows(html)).toEqual(["mpillow-basic:approved"]);
    expect(text(html)).toContain("Basic Mpillow Shows on the Basic Mpillow page");
    expect(text(html)).not.toContain("Write a review");
    expect(googleCards(html)).toEqual(["offer", "offer"]);
    expect(text(html)).toContain("For your Basic Mpillow review · sent Tue 1 Dec");
  });

  describe("+N earned is what the ledger paid, not today's amount", () => {
    const paid = { reviews: [review(BASIC, "approved", 5)], ledger: [{ customer_id: ME, kind: "review_checked", activity_key: BASIC, points: 100 }] };

    it.each(["150", "0"])("shows +100 earned with Points on and points_review now %s", async (now) => {
      const html = await render({ ...paid, settings: { points_review: now } });
      expect(earned(html)).toEqual(["+100 earned"]);
      expect(promised(html)).toEqual([]);
    });

    it("hides +100 earned while Points is off", async () => {
      expect(earned(await render({ ...paid, settings: { points_enabled: "false" } }))).toEqual([]);
    });

    it("shows nothing earned for an approved review not paid", async () => {
      expect(earned(await render({ reviews: [review(BASIC, "approved", 5)] }))).toEqual([]);
    });
  });
});
