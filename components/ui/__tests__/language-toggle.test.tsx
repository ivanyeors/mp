import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/shop",
  useSearchParams: () => new URLSearchParams("tier=basic"),
}));

const { LanguageToggle } = await import("../language-toggle");

describe("language toggle", () => {
  it("links to the country picker with ?from= and rel=nofollow", () => {
    const html = renderToStaticMarkup(<LanguageToggle />);
    expect(html).toContain('href="/en-sg/country?from=%2Fshop%3Ftier%3Dbasic"');
    expect(html).toContain('rel="nofollow"');
  });
});
