import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

const { GoogleAnalytics } = await import("../google-analytics");

function markupAt(pathname: string): string {
  nav.pathname = pathname;
  return renderToStaticMarkup(<GoogleAnalytics gtmId="GTM-TEST" gaMeasurementId="G-TEST" />);
}

describe("Google Analytics tag", () => {
  it("loads on public pages", () => {
    expect(markupAt("/en-sg/shop")).toContain("googletagmanager.com");
  });

  it("does not load on the Admin Panel or other staff-only pages", () => {
    for (const p of ["/en-sg/settings", "/en-sg/settings/orders", "/zh-sg/settings/inventory", "/en-sg/page-builder-preview/home", "/en-sg/sunburst-demo"]) {
      expect(markupAt(p), p).toBe("");
    }
  });
});
