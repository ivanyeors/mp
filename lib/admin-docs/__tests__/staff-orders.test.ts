import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { DocArticle } from "@/components/settings/doc-article";
import { PAID_COLLECT_LATER, PAID_HAND_OVER, PAID_SHIPPED } from "@/lib/configurator/counter-pay";
import { PAY_LINK_LIFETIME_DAYS } from "@/lib/staff-orders/shared";
import { OUTSIDE_STRIPE_METHOD_LABELS } from "@/lib/ecommerce/outside-stripe";
import { DRAFT_MAX_AGE_MS } from "@/lib/editor-drafts";
import { ADMIN_GUIDES } from "../guides";
import { staffOrdersGuideSections } from "../staff-orders";

describe("Staff orders guide", () => {
  const sections = staffOrdersGuideSections();
  const words = sections
    .flatMap((s) => s.blocks)
    .map((b) => ("text" in b ? b.text : "items" in b ? b.items.map((i) => (typeof i === "string" ? i : i.label)).join(" ") : "rows" in b ? b.rows.flat().join(" ") : ""))
    .join(" ");

  it("runs what → make → address → draft → fillings → send → paid → pay → after → counter → in-store, and is listed", () => {
    expect(sections.map((s) => s.id)).toEqual(["what", "make", "address", "draft", "fillings", "send", "paid", "pay", "after", "counter", "in-store"]);
    expect(ADMIN_GUIDES.map((g) => g.slug)).toContain("staff-orders");
  });

  it("says where a draft is kept, and that a typed address is saved to the Customer with the order", () => {
    expect(words).toContain("A draft is kept on the device and browser you made it on");
    expect(words).toContain(`for ${DRAFT_MAX_AGE_MS / 86_400_000} days`);
    expect(words).toContain("Nothing is created, charged, emailed or taken from stock for a draft");
    expect(words).toContain("it is saved when the order is created");
    expect(words).toContain("needs the Customers: make changes permission");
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

  it("says Pay in-store sends nothing and settles only on Mark as paid, with the method Staff pick", () => {
    expect(words).toContain("Press Pay in-store");
    expect(words).toContain("No payment link is emailed");
    expect(words).toContain("Nothing is charged, taken from stock or emailed before you press Mark as paid");
    expect(words).toContain("Press Mark paid another way on the Order page");
    expect(words).not.toMatch(/press Mark as paid on the order/i);
    expect(words).toContain(OUTSIDE_STRIPE_METHOD_LABELS.bank_transfer);
    expect(words).toContain("Pay in-store takes no points");
    expect(words).toContain("never gets two orders");
    expect(words).toContain("reads Email the link again only after it has been sent");
    expect(words).toContain("Mark as shipped appears on the Order page only once the order is paid");
    expect(words).toContain("A Result awaiting payment can't be deleted");
  });

  it("says a paid Self-collect order is handed over with Mark as collected, with no tracking number and no email", () => {
    expect(words).toContain("press Mark as collected on the Order page when they collect it");
    expect(words).toContain("A Self-collect order shows Mark as collected instead");
    expect(words).toContain("Press Mark as collected on the order and confirm. It becomes Delivered now");
    expect(words).toContain("No tracking number is asked for and no email is sent");
    expect(words).toContain("A Self-collect order never shows Mark as shipped");
    expect(words).not.toContain("mark it delivered from the Order page");
    expect(words).toContain("a Self-collect customisation that is not a pre-order is delivered at payment.");
    expect(words).not.toContain("whatever the stock count says");
    expect(words).toContain("A Self-collect pre-order waits: press Mark as collected when the customer takes it");
    expect(words).not.toContain("built from stock");
    expect(words).not.toContain("the build was in stock");
  });

  it("links to Customers with the locale", () => {
    const html = renderToStaticMarkup(createElement(DocArticle, { sections, to: (href: string) => `/en-sg${href}` }));
    expect(html).toContain('href="/en-sg/settings/customers"');
  });
});
