import { MPILLOW_ABOUT, MPILLOW_FACTS } from "@/lib/ai/mpillow-facts";
import type { WeeklyAvailability } from "@/lib/appointments/settings";
import { getAppointmentSettings } from "@/lib/appointments/settings-store";
import { SUPPORT_WHATSAPP_DISPLAY } from "@/lib/contact";
import { getFaqPageData, stripMarkdownForSchema } from "@/lib/faq";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { enUS } from "@/lib/i18n/messages/en-US";
import { getBolsterFromPriceLabel, getPillowXsFromPriceLabel } from "@/lib/landing-page-data";
import { readBookingLocations } from "@/lib/locations";
import { getPageFaq } from "@/lib/page-faq";
import { FIXED_FAQ_SURFACES, type FixedFaqSurface } from "@/lib/page-faq/types";
import { returnsWarrantyForChat } from "@/lib/policy/returns-warranty";
import { copyMoney, interpolateServiceCopy, type ServiceCopyValues } from "@/lib/pricing/service-copy";
import {
  loadReadjustmentPolicy,
  loadServiceFees,
  type ReadjustmentPolicy,
  type ServiceFees,
} from "@/lib/pricing/service-prices";
import { isSitePage, type SITE_PAGES } from "@/lib/routing/site-pages";
import { supabaseAdmin } from "@/lib/supabase/server";
import { weeklyHoursLines } from "./team-hours";

export const CHAT_KNOWLEDGE_SECTION_IDS = [
  "about",
  "faq",
  "product-faq",
  "policy",
  "fees",
  "prices",
  "locations",
  "team-hours",
  "reach-us",
  "self-service",
] as const;

export type ChatKnowledgeSectionId = (typeof CHAT_KNOWLEDGE_SECTION_IDS)[number];

export type ChatKnowledgeSection = { id: ChatKnowledgeSectionId; title: string; text: string; links: string[] };

export type ChatKnowledge = {
  text: string;
  sections: ChatKnowledgeSection[];
  missing: ChatKnowledgeSectionId[];
  links: string[];
};

export type QuestionAndAnswer = { question: string; answer: string };

export type PriceProduct = "basic" | "premium" | "bolster";

export type ChatKnowledgeDeps = {
  readFaq: () => Promise<{ label: string; items: QuestionAndAnswer[] }[]>;
  readPageFaq: (surface: FixedFaqSurface) => Promise<{ title: string; items: QuestionAndAnswer[] } | null>;
  readServiceFees: () => Promise<ServiceFees>;
  readReadjustmentPolicy: () => Promise<ReadjustmentPolicy>;
  readPriceLabel: (product: PriceProduct) => Promise<string>;
  readLocations: () => Promise<{ name: string; address: string }[]>;
  readAvailability: () => Promise<WeeklyAvailability>;
  readHomeVisits: () => Promise<{ enabled: boolean; leadDays: number }>;
};

const DEFAULT_DEPS: ChatKnowledgeDeps = {
  readFaq: () => getFaqPageData(DEFAULT_LOCALE),
  readPageFaq: (surface) => getPageFaq(surface, DEFAULT_LOCALE),
  readServiceFees: () => loadServiceFees(supabaseAdmin()),
  readReadjustmentPolicy: () => loadReadjustmentPolicy(supabaseAdmin()),
  readPriceLabel: (product) => (product === "bolster" ? getBolsterFromPriceLabel() : getPillowXsFromPriceLabel(product)),
  readLocations: readBookingLocations,
  readAvailability: async () => (await getAppointmentSettings()).availability,
  readHomeVisits: async () => {
    const { homeVisitsEnabled, homeVisitLeadDays } = await getAppointmentSettings();
    return { enabled: homeVisitsEnabled, leadDays: homeVisitLeadDays };
  },
};

type SitePath = (typeof SITE_PAGES)[number];

const link = (words: string, path: SitePath, query = "") => `[${words}](${path}${query})`;

export type SelfServiceAction = { action: string; words: string; path: SitePath; after?: string };

export const SELF_SERVICE_ACTIONS: SelfServiceAction[] = [
  { action: "Book a fitting", words: "Book a fitting", path: "/appointments" },
  {
    action: "Change the time or place of a booked fitting",
    words: "Your bookings",
    path: "/account/bookings",
    after: "sign in first",
  },
  { action: "See an order and its delivery", words: "Your orders", path: "/account/orders", after: "sign in first" },
  {
    action: "Start a Return",
    words: "Your orders",
    path: "/account/orders",
    after: "open the order and start the Return from it",
  },
  { action: "See your points balance", words: "Your account", path: "/account", after: "sign in first" },
];

const PRICE_LINES: { product: PriceProduct; name: string; words: string; path: SitePath }[] = [
  { product: "basic", name: "Mpillow Basic (size XS)", words: "Customise an Mpillow Basic", path: "/mp-basic" },
  { product: "premium", name: "Mpillow Premium (size XS)", words: "Customise an Mpillow Premium", path: "/mp-config" },
  { product: "bolster", name: "Mbolster", words: "Customise an Mbolster", path: "/mbolster-config" },
];

const NO_PRICE = "—";

const SECTION_TITLES: Record<ChatKnowledgeSectionId, string> = {
  about: "About Mpillow",
  faq: "FAQ",
  "product-faq": "Product FAQs",
  policy: "Shipping, warranty and the no-refund policy",
  fees: "Service fees",
  prices: "Prices",
  locations: "Locations",
  "team-hours": "Team hours",
  "reach-us": "How to reach us",
  "self-service": "Do it yourself",
};

const LINK = /\[([^\]]*)\]\(([^)\s]*)\)/g;

function isAllowedLink(href: string): boolean {
  if (!href.startsWith("/") || href.startsWith("//") || href.includes("\\")) return false;
  return isSitePage(href.split(/[?#]/)[0]);
}

export function keepSiteLinks(text: string): { text: string; links: string[] } {
  let out = text;
  for (let prev = ""; prev !== out; ) {
    prev = out;
    out = out.replace(LINK, (whole, words: string, href: string) => (isAllowedLink(href) && !words.includes("[") ? whole : words));
  }
  return { text: out, links: [...new Set([...out.matchAll(LINK)].map((m) => m[2]))] };
}

function plain(text: string): string {
  let out = text;
  for (let prev = ""; prev !== out; ) {
    prev = out;
    out = stripMarkdownForSchema(out);
  }
  return out.replace(/\s+/g, " ").trim();
}

const qa = (items: QuestionAndAnswer[]) => items.map((i) => `Q: ${plain(i.question)}\nA: ${plain(i.answer)}`).join("\n\n");

function serviceCopy(fees: ServiceFees, policy: ReadjustmentPolicy): ServiceCopyValues {
  return {
    measurementPremium: copyMoney(fees.measurement_premium.msrp),
    measurementBasic: copyMoney(fees.measurement_basic.msrp),
    readjustmentFee: copyMoney(fees.readjustment.msrp),
    homeVisitFee: copyMoney(fees.home_visit.msrp),
    freeWindowDays: String(policy.freeWindowDays),
  };
}

const FEE_PLACEHOLDER = /\{(measurementPremium|measurementBasic|readjustmentFee)\}/;

type Writers = Record<ChatKnowledgeSectionId, () => Promise<string | null>>;

function writers(deps: ChatKnowledgeDeps): Writers {
  let copy: Promise<ServiceCopyValues> | null = null;
  const serviceCopyValues = () =>
    (copy ??= Promise.all([deps.readServiceFees(), deps.readReadjustmentPolicy()]).then(([f, p]) => serviceCopy(f, p)));

  const homeVisitLines = async (): Promise<string[]> => {
    const visits = await deps.readHomeVisits().catch(() => null);
    if (!visits?.enabled) return [];
    const fee = await serviceCopyValues().then((v) => v.homeVisitFee).catch(() => null);
    const notice =
      visits.leadDays > 0 ? ` Book at least ${visits.leadDays} ${visits.leadDays === 1 ? "day" : "days"} ahead.` : "";
    const feeLine =
      fee === null
        ? "Any home visit fee is paid online when booking; the booking page shows the amount."
        : fee === copyMoney(0)
          ? "No call-out fee."
          : `Home visit fee: ${fee} per visit, paid online when booking, within 15 minutes of choosing a time. The visit is confirmed once it is paid. There are no refunds on the fee if the customer cancels; the date or time can still be changed until the day before.`;
    return [
      `- Home visit: we come to the customer's home in Singapore for a customisation fitting (not a re-adjustment). ${link("Book a home visit", "/appointments", "?type=customisation&visit=home")}.${notice}`,
      `- ${feeLine} The measurement fee applies as in the studio and is paid in person.`,
      "- A booked home visit can move to another date or time, but not to another place: to switch to a studio visit, the customer messages us. There are no refunds on a paid home visit fee.",
    ];
  };

  return {
    about: async () => [`${MPILLOW_ABOUT}.`, ...MPILLOW_FACTS.map((f) => `- ${f}`)].join("\n"),
    faq: async () => {
      const categories = (await deps.readFaq()).filter((c) => c.items.length > 0);
      if (categories.length === 0) return null;
      return categories.map((c) => `### ${plain(c.label)}\n${qa(c.items)}`).join("\n\n");
    },
    "product-faq": async () => {
      const sets = await Promise.all(FIXED_FAQ_SURFACES.map((s) => deps.readPageFaq(s).catch(() => null)));
      const found = sets.flatMap((s) => (s && s.items.length > 0 ? [s] : []));
      if (found.length === 0) return null;
      return found.map((s) => `### ${plain(s.title)}\n${qa(s.items)}`).join("\n\n");
    },
    policy: async () => returnsWarrantyForChat(await serviceCopyValues()),
    fees: async () => {
      const values = await serviceCopyValues();
      return enUS.slides.premiumMpillow.pricingNotes
        .filter((note) => FEE_PLACEHOLDER.test(note))
        .map((note) => `- ${interpolateServiceCopy(note, values)}`)
        .join("\n");
    },
    prices: async () => {
      const labels = await Promise.all(PRICE_LINES.map((p) => deps.readPriceLabel(p.product).catch(() => NO_PRICE)));
      const lines = PRICE_LINES.flatMap((p, i) =>
        labels[i] && labels[i] !== NO_PRICE ? [`- ${p.name}: from ${labels[i]}. ${link(p.words, p.path)}`] : [],
      );
      if (lines.length === 0) return null;
      return [
        "Starting prices; the exact price depends on the size and build chosen in the configurator.",
        ...lines,
      ].join("\n");
    },
    locations: async () => {
      const places = (await deps.readLocations())
        .map((l) => ({ name: plain(l.name), address: plain(l.address) }))
        .filter((l) => l.name)
        .map((l) => `- ${l.name}${l.address ? `: ${l.address}` : ""}`);
      const lines = [...places, ...(await homeVisitLines())];
      return lines.length ? lines.join("\n") : null;
    },
    "team-hours": async () => {
      const lines = weeklyHoursLines(await deps.readAvailability());
      if (lines.length === 0) return null;
      return ["Singapore time:", ...lines.map((l) => `- ${l}`)].join("\n");
    },
    "reach-us": async () =>
      [
        `- WhatsApp: ${SUPPORT_WHATSAPP_DISPLAY}`,
        `- The Support page: ${link("Contact us", "/support")}`,
        `- Book a fitting: ${link("Book a fitting", "/appointments")}`,
      ].join("\n"),
    "self-service": async () =>
      SELF_SERVICE_ACTIONS.map((a) => `- ${a.action}: ${link(a.words, a.path)}${a.after ? ` (${a.after})` : ""}`).join("\n"),
  };
}

export async function buildChatKnowledge(
  opts: { sections?: readonly ChatKnowledgeSectionId[]; deps?: Partial<ChatKnowledgeDeps> } = {},
): Promise<ChatKnowledge> {
  const deps = { ...DEFAULT_DEPS, ...opts.deps };
  const wanted = CHAT_KNOWLEDGE_SECTION_IDS.filter((id) => !opts.sections || opts.sections.includes(id));
  const write = writers(deps);
  const results = await Promise.all(
    wanted.map(async (id) => {
      try {
        return { id, body: await write[id]() };
      } catch (err) {
        console.error(`[support/chat] knowledge section "${id}" unavailable:`, err);
        return { id, body: null };
      }
    }),
  );

  const sections: ChatKnowledgeSection[] = [];
  const missing: ChatKnowledgeSectionId[] = [];
  for (const { id, body } of results) {
    if (!body?.trim()) {
      missing.push(id);
      continue;
    }
    const { text, links } = keepSiteLinks(`## ${SECTION_TITLES[id]}\n${body.trim()}`);
    sections.push({ id, title: SECTION_TITLES[id], text, links });
  }

  const text = sections.map((s) => s.text).join("\n\n");
  const links = [...new Set(sections.flatMap((s) => s.links))];
  console.info(`[support/chat] knowledge: ${text.split(/\s+/).filter(Boolean).length} words, missing [${missing.join(", ")}]`);
  return { text, sections, missing, links };
}
