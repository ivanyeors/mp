import { describe, expect, it } from "vitest";
import type { GuideIndexEntry } from "../registry";
import { searchGuides } from "../search";
import { slugForHref } from "../slug";

const index: GuideIndexEntry[] = [
  {
    slug: "orders",
    href: "/settings/orders",
    area: "CRM",
    title: "Orders",
    summary: "Every order and where it is.",
    keywords: ["shipping", "refund"],
    tasks: [
      { id: "refund-order", title: "Refund an order", summary: "Send money back." },
      { id: "ship-order", title: "Mark an order as shipped", summary: "Add tracking. A refund is not needed." },
    ],
  },
  {
    slug: "customers",
    href: "/settings/customers",
    area: "CRM",
    title: "Customers",
    summary: "Profiles and follow-ups.",
    keywords: ["crm"],
    tasks: [{ id: "find", title: "Find a customer", summary: "Search by name." }],
  },
];
const articles = [{ slug: "points", title: "Mpillow Points", summary: "How points are earned, and refunds.", updated: "8 November 2026" }];

describe("searching the guides", () => {
  it("finds nothing to show for an empty search", () => {
    expect(searchGuides(index, articles, "   ")).toBeNull();
  });

  it("finds tasks by their words, title matches first, with the page each belongs to", () => {
    const found = searchGuides(index, articles, "Refund")!;
    expect(found.tasks.map((t) => t.task)).toEqual(["refund-order", "ship-order"]);
    expect(found.tasks[0].guideTitle).toBe("Orders");
    expect(found.guides.map((g) => g.slug)).toEqual(["orders"]);
    expect(found.articles.map((a) => a.slug)).toEqual(["points"]);
  });

  it("needs every word, in any order, and finds a page by its name or keyword", () => {
    expect(searchGuides(index, articles, "order shipped")!.tasks.map((t) => t.task)).toEqual(["ship-order"]);
    expect(searchGuides(index, articles, "crm")!.guides.map((g) => g.slug)).toEqual(["orders", "customers"]);
    expect(searchGuides(index, articles, "customers")!.tasks.map((t) => t.task)).toEqual(["find"]);
    expect(searchGuides(index, articles, "zebra")).toEqual({ tasks: [], guides: [], articles: [] });
  });
});

describe("a guide's address", () => {
  it("comes from its page's, with the two General pages told apart", () => {
    expect(slugForHref("/settings/orders")).toBe("orders");
    expect(slugForHref("/settings/costings/services")).toBe("costings-services");
    expect(slugForHref("/settings/product-builder/rules-engine")).toBe("product-builder-rules-engine");
    expect(slugForHref("/settings")).toBe("general");
    expect(slugForHref("/settings/general")).toBe("api-configs");
  });
});
