import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SectionElements } from "./section-elements";
import type { RenderElement } from "@/lib/page-builder/elements";

const elements: RenderElement[] = [
  { id: "e", type: "eyebrow", text: "Christmas" },
  { id: "h", type: "heading", text: "Gift better sleep" },
  { id: "t", type: "text", text: "Vouchers in $100 and $200." },
  { id: "b1", type: "button", label: "Shop vouchers", url: "/shop", style: "primary" },
  { id: "b2", type: "button", label: "Our studio", url: "https://example.com/studio", style: "secondary" },
  { id: "h2", type: "heading", text: "How it works" },
  { id: "l", type: "list", items: ["Pick an amount", "We email it"] },
  { id: "b3", type: "button", label: "Read more", url: "/faq", style: "link" },
];

describe("SectionElements", () => {
  const html = renderToStaticMarkup(<SectionElements elements={elements} look="banner" />);

  it("renders the elements in their order", () => {
    const order = ["Christmas", "Gift better sleep", "Vouchers in", "Shop vouchers", "Our studio", "How it works", "Pick an amount", "Read more"];
    const at = order.map((text) => html.indexOf(text));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("gives the section one h2 and makes later headings h3", () => {
    expect(html.match(/<h2/g)).toHaveLength(1);
    expect(html).toMatch(/<h2[^>]*>Gift better sleep<\/h2>/);
    expect(html).toMatch(/<h3[^>]*>How it works<\/h3>/);
  });

  it("puts neighbouring buttons in one row and a later button in its own", () => {
    const rows = html.split('<div class="flex flex-wrap').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("Shop vouchers");
    expect(rows[0]).toContain("Our studio");
    expect(rows[1]).toContain("Read more");
  });

  it("opens an outside link in a new tab without handing over the opener, and keeps site links in the tab, under the language prefix", () => {
    expect(html).toMatch(/<a href="https:\/\/example\.com\/studio" target="_blank" rel="noopener noreferrer"/);
    expect(html).toMatch(/<a[^>]*href="\/en-sg\/shop"/);
    expect(html.match(/target="_blank"/g)).toHaveLength(1);
  });

  it("renders nothing for an empty list", () => {
    expect(renderToStaticMarkup(<SectionElements elements={[]} look="column" />)).toBe("");
  });
});
