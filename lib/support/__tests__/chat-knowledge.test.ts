import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPOINTMENT_SETTINGS } from "@/lib/appointments/settings";
import { findClaims } from "@/lib/claims";
import { FAQ_DEFAULTS } from "@/lib/faq/defaults";
import { PAGE_FAQ_DEFAULTS } from "@/lib/page-faq/defaults";
import { SITE_PAGES } from "@/lib/routing/site-pages";
import { buildChatKnowledge, CHAT_KNOWLEDGE_SECTION_IDS, SELF_SERVICE_ACTIONS, type ChatKnowledgeDeps } from "../chat-knowledge";
import { uncoveredTopics } from "../chat-knowledge-coverage";

const FAQ = [
  {
    label: "Sizing",
    items: [{ question: "How do I choose my pillow size?", answer: "Measure your **shoulder width** and see the [sizing chart](/mp-config)." }],
  },
];

const FEES = {
  measurement_premium: { msrp: 55, currency: "SGD" },
  measurement_basic: { msrp: 35, currency: "SGD" },
  readjustment: { msrp: 42, currency: "SGD" },
};

const PRICES = { basic: "$129", premium: "$219", bolster: "$89" } as const;

function stubs(over: Partial<ChatKnowledgeDeps> = {}): Partial<ChatKnowledgeDeps> {
  return {
    readFaq: async () => FAQ,
    readPageFaq: async (surface) =>
      surface === "mp-config"
        ? { title: "Customising FAQ", items: [{ question: "Can I change the height later?", answer: "Yes, at a re-adjustment visit." }] }
        : null,
    readServiceFees: async () => FEES,
    readReadjustmentPolicy: async () => ({ freeVisits: 1, freeWindowDays: 45 }),
    readPriceLabel: async (p) => PRICES[p],
    readLocations: async () => [
      { name: "Mpillow Studio Bugis", address: "1 Sample Road, Singapore 100001" },
      { name: "Partner Clinic Tampines", address: "2 Sample Street, Singapore 500002" },
    ],
    readAvailability: async () => DEFAULT_APPOINTMENT_SETTINGS.availability,
    ...over,
  };
}

const build = (over: Partial<ChatKnowledgeDeps> = {}, sections?: (typeof CHAT_KNOWLEDGE_SECTION_IDS)[number][]) =>
  buildChatKnowledge({ deps: stubs(over), sections });

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("buildChatKnowledge with every reader stubbed", () => {
  it("carries the FAQ, the three from prices, the readjustment fee, each location and the Team hours", async () => {
    const k = await build();
    expect(k.missing).toEqual([]);
    expect(k.sections.map((s) => s.id)).toEqual([...CHAT_KNOWLEDGE_SECTION_IDS]);
    expect(k.text).toContain("How do I choose my pillow size?");
    expect(k.text).toContain("Measure your shoulder width and see the sizing chart.");
    expect(k.text).toContain("Mpillow Basic (size XS): from $129");
    expect(k.text).toContain("Mpillow Premium (size XS): from $219");
    expect(k.text).toContain("Mbolster: from $89");
    expect(k.text).toContain("$42 per visit, paid in person");
    expect(k.text).toContain("$55 (Premium)");
    expect(k.text).toContain("Mpillow Studio Bugis: 1 Sample Road, Singapore 100001");
    expect(k.text).toContain("Partner Clinic Tampines");
    expect(k.text).toContain("Tue to Sat, 10am to 7pm");
    expect(k.text).toContain("Can I change the height later?");
  });

  it("leaves out a price whose getter answers the dash, and never prints a dash price", async () => {
    const k = await build({ readPriceLabel: async (p) => (p === "premium" ? "—" : PRICES[p]) });
    expect(k.text).not.toContain("Mpillow Premium (size XS)");
    expect(k.text).not.toMatch(/from\s*—/);
    expect(k.text).toContain("Mpillow Basic (size XS): from $129");
    expect(k.missing).toEqual([]);
  });

  it("names prices missing when every getter answers the dash", async () => {
    const k = await build({ readPriceLabel: async () => "—" });
    expect(k.missing).toEqual(["prices"]);
    expect(k.text).not.toMatch(/from\s*—/);
  });

  it("leaves the FAQ out and names it missing when its read fails, and keeps every other section", async () => {
    for (const readFaq of [async () => [], async () => Promise.reject(new Error("db down"))]) {
      const k = await build({ readFaq });
      expect(k.missing).toEqual(["faq"]);
      expect(k.text).not.toContain("How do I choose my pillow size?");
      expect(k.sections.map((s) => s.id)).toEqual(CHAT_KNOWLEDGE_SECTION_IDS.filter((id) => id !== "faq"));
    }
  });

  it("leaves the fees out, with no default fee, when the service-price read fails", async () => {
    const k = await build({ readServiceFees: async () => Promise.reject(new Error("service_prices unreadable")) });
    expect(k.missing).toContain("fees");
    expect(k.sections.map((s) => s.id)).not.toContain("fees");
    expect(k.text).not.toContain("$30");
    expect(k.text).not.toContain("$50");
    expect(k.text).not.toMatch(/\{(readjustmentFee|freeWindowDays|measurement\w+)\}/);
  });

  it("states the no-refund policy from the policy module", async () => {
    const k = await build();
    expect(k.text).toContain("do not offer refunds");
    expect(k.text).toContain("3 to 5 business days");
    expect(k.text).toContain("10-year fillings warranty");
    expect(k.text).toContain("One free adjustment within 45 days");
  });

  it("returns only the sections asked for", async () => {
    const k = await build({}, ["prices"]);
    expect(k.sections.map((s) => s.id)).toEqual(["prices"]);
    expect(k.text).toContain("from $129");
    expect(k.text).not.toContain("How do I choose my pillow size?");
    expect(k.text).not.toContain("Q:");
  });
});

describe("Chat knowledge links", () => {
  const INTERNAL = /\[[^\]]+\]\((\/[^)\s]*)\)/g;

  it("lists every internal path its text carries, each written as [words](/path)", async () => {
    const k = await build();
    const inText = [...new Set([...k.text.matchAll(INTERNAL)].map((m) => m[1]))].sort();
    expect([...k.links].sort()).toEqual(inText);
    expect(k.links).toEqual(expect.arrayContaining(["/appointments", "/account/orders", "/mp-config", "/shipping-refund-policies"]));
    expect(k.text.match(/\]\(\//g)?.length).toBe([...k.text.matchAll(INTERNAL)].length);
  });

  it("returns only the filtered section's links", async () => {
    const k = await build({}, ["prices"]);
    expect([...k.links].sort()).toEqual(["/mbolster-config", "/mp-basic", "/mp-config"]);
  });

  it("points every Do it yourself link at a page that exists", async () => {
    const appDir = path.join(process.cwd(), "app", "[lang]");
    const k = await build({}, ["self-service"]);
    expect(k.links.length).toBeGreaterThan(0);
    expect(new Set(k.links)).toEqual(new Set(SELF_SERVICE_ACTIONS.map((a) => a.path)));
    for (const href of k.links) {
      const route = href.split("?")[0];
      expect(SITE_PAGES as readonly string[], href).toContain(route);
      expect(fs.existsSync(path.join(appDir, route, "page.tsx")), `${route} has no page.tsx`).toBe(true);
    }
  });

  it("points every link in the whole knowledge at a site page", async () => {
    const k = await build();
    for (const href of k.links) expect(SITE_PAGES as readonly string[], href).toContain(href.split("?")[0]);
  });
});

describe("Chat knowledge from the published defaults", () => {
  const en = <T extends { "en-US": unknown }>(x: T) => x["en-US"] as T["en-US"];
  const defaults = stubs({
    readFaq: async () =>
      FAQ_DEFAULTS.map((c) => ({ label: en(c.labels), items: c.items.map((i) => en(i.content)) })),
    readPageFaq: async (surface) => {
      const set = PAGE_FAQ_DEFAULTS.find((s) => s.surfaceKey === surface);
      return set ? { title: en(set.titles), items: set.items.map((i) => en(i.content)) } : null;
    },
  });

  it("holds no word the claims rules flag in what this slice writes", async () => {
    const k = await buildChatKnowledge({ deps: defaults });
    expect(k.missing).toEqual([]);
    const written = k.sections.filter((s) => s.id !== "faq" && s.id !== "product-faq");
    for (const s of written) expect(findClaims(s.text), s.id).toEqual([]);
  });

  it("flags the one seeded FAQ answer that says treatment, so it is caught before a chat", async () => {
    const k = await buildChatKnowledge({ deps: defaults, sections: ["faq", "product-faq"] });
    const flagged = k.text.split("\n\n").filter((block) => findClaims(block).length > 0);
    expect(flagged.map((b) => b.match(/Q: (.*)/)?.[1])).toEqual(["Can a customised pillow help with tech neck strain at night?"]);
  });

  it("catches a FAQ answer that breaks the claims rules", async () => {
    const k = await build({ readFaq: async () => [{ label: "Health", items: [{ question: "Does it help?", answer: "It relieves neck pain." }] }] });
    expect(findClaims(k.text).length).toBeGreaterThan(0);
  });

  it("stays under about 6,000 words, and logs its length", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const k = await buildChatKnowledge({ deps: defaults });
    const words = k.text.split(/\s+/).filter(Boolean).length;
    expect(words).toBeLessThan(6000);
    expect(info).toHaveBeenCalledWith(expect.stringContaining(`knowledge: ${words} words`));
  });
});

describe("uncoveredTopics", () => {
  it("lists instalments until a FAQ entry speaks of them", async () => {
    const before = await build();
    expect(before.text).not.toMatch(/instal/i);
    expect(uncoveredTopics(before).map((t) => t.id)).toContain("instalments");

    const after = await build({
      readFaq: async () => [
        ...FAQ,
        { label: "Payment", items: [{ question: "Do you offer instalment plans?", answer: "The owner writes this answer." }] },
      ],
    });
    expect(uncoveredTopics(after).map((t) => t.id)).not.toContain("instalments");
  });

  it("reads only the FAQ, so a policy line does not count as an answer", async () => {
    const k = await build({ readFaq: async () => Promise.reject(new Error("down")), readPageFaq: async () => null });
    expect(k.text).toContain("Delivery rates depend on your address");
    expect(uncoveredTopics(k).map((t) => t.id)).toEqual([
      "delivery-fees",
      "self-collection",
      "overseas-shipping",
      "payment-methods",
      "instalments",
      "promo-codes",
      "points",
      "walk-ins",
      "child-fitting",
      "gift-fitting",
    ]);
  });
});
