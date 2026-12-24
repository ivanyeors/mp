import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/pricing/service-copy", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pricing/service-copy")>()),
  loadServiceCopyValues: async () => ({
    measurementPremium: "$55",
    measurementBasic: "$35",
    readjustmentFee: "$42",
    homeVisitFee: "$25",
    freeWindowDays: "45",
  }),
}));
vi.mock("@/components/support/open-chat-button", () => ({
  OpenChatButton: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
}));
vi.mock("@/components/shop/delivery-estimator", () => ({
  DeliveryEstimator: () => <div>[delivery estimator]</div>,
}));

const { ReturnsWarrantyPage } = await import("../returns-warranty-page");

const BLOCK = /<\/(p|li|h1|h2|h3|div|section|nav|a|button|ul|main)>/g;

function textOf(html: string): string {
  return html
    .replace(/<!-- -->/g, "")
    .replace(BLOCK, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function hrefsOf(html: string): string[] {
  return [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
}

describe("the returns and warranty page", async () => {
  const html = renderToStaticMarkup(await ReturnsWarrantyPage({ params: Promise.resolve({ lang: "en-sg" }) }));

  it("reads exactly as it did before its facts moved into lib/policies", () => {
    expect(textOf(html)).toMatchSnapshot();
  });

  it("links to the same places", () => {
    expect(hrefsOf(html)).toMatchSnapshot();
  });
});
