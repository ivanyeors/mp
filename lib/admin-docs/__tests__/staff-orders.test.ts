import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { DocArticle } from "@/components/settings/doc-article";
import { PAID_COLLECT_LATER, PAID_HAND_OVER, PAID_SHIPPED } from "@/lib/configurator/counter-pay";
import { PAY_LINK_LIFETIME_DAYS } from "@/lib/staff-orders/shared";
import { ADMIN_GUIDES } from "../guides";
import { staffOrdersGuideSections } from "../staff-orders";

describe("Staff orders guide", () => {
  const sections = staffOrdersGuideSections();
  const words = sections
    .flatMap((s) => s.blocks)
    .map((b) => ("text" in b ? b.text : "items" in b ? b.items.map((i) => (typeof i === "string" ? i : i.label)).join(" ") : "rows" in b ? b.rows.flat().join(" ") : ""))
    .join(" ");

  it("runs what → make → fillings → send → paid → pay → after → counter, and is listed", () => {
    expect(sections.map((s) => s.id)).toEqual(["what", "make", "fillings", "send", "paid", "pay", "after", "counter"]);
    expect(ADMIN_GUIDES.map((g) => g.slug)).toContain("staff-orders");
  });

  it("reads the link's lifetime from the code, and says Staff never set a price", () => {
    expect(words).toContain(`works for ${PAY_LINK_LIFETIME_DAYS} days`);
    expect(words).toContain("never the price");
    expect(words).toContain("does not change with the fillings");
    expect(words).toContain("A different cover or case changes it only where Costings prices that one differently");
    expect(words).toContain("a bolster has no cover");
    expect(words).toContain("still needs measuring is a customisation (a Result), not an order here");
  });

  it("says how a customisation in the shop is paid, with the three paid wordings the Staff device shows", () => {
    expect(words).toContain("no card is ever typed on your device");
    expect(words).toContain("Self-collect is chosen for you");
    for (const wording of [PAID_HAND_OVER, PAID_COLLECT_LATER, PAID_SHIPPED]) expect(words).toContain(wording);
  });

  it("links to Customers with the locale", () => {
    const html = renderToStaticMarkup(createElement(DocArticle, { sections, to: (href: string) => `/en-sg${href}` }));
    expect(html).toContain('href="/en-sg/settings/customers"');
  });
});
