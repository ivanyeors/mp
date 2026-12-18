import { EMAIL_OR_DOMAIN_IN_TEXT, maskSensitive } from "./mask";

export const CHAT_TOPICS = [
  { id: "sizing_and_fit", label: "Sizing and fit", asks: "which size, fit, pillow height, sleeping position" },
  { id: "product_choice", label: "Choosing a product", asks: "Mpillow Basic, Mpillow Premium or Mbolster; materials; what is inside" },
  { id: "care", label: "Care", asks: "washing, covers, how long a pillow lasts" },
  { id: "prices", label: "Prices", asks: "product prices, the price of a custom build" },
  { id: "service_fees", label: "Service fees", asks: "fitting and re-adjustment fees" },
  { id: "fitting_process", label: "How a fitting works", asks: "how a fitting works, how long it takes, what to bring" },
  { id: "booking", label: "Booking", asks: "booking, moving or cancelling a fitting; their own appointment" },
  { id: "locations_and_hours", label: "Locations and hours", asks: "where we are, opening hours, walk-ins, parking" },
  { id: "order_status", label: "Order status", asks: "where an order is, tracking" },
  { id: "delivery", label: "Delivery", asks: "delivery timelines and fees, self-collection, overseas shipping" },
  { id: "payment", label: "Payment", asks: "payment methods, instalments" },
  { id: "promotions", label: "Promotions", asks: "promo codes, discounts, sales" },
  { id: "returns_and_exchanges", label: "Returns and exchanges", asks: "the no-refund policy, exchanges, upgrades, a Return's progress" },
  { id: "warranty_and_adjustments", label: "Warranty and adjustments", asks: "the fillings warranty, re-adjustments, a worn pillow" },
  { id: "points_and_account", label: "Points and account", asks: "points, signing in, account details" },
  { id: "gifts_and_family", label: "Gifts and family", asks: "a gift, a fitting for a child or another family member" },
  { id: "complaint", label: "Complaint", asks: "unhappy with a product, a fitting or the service" },
  { id: "other", label: "Other", asks: "anything else" },
] as const satisfies readonly { id: string; label: string; asks: string }[];

export type ChatTopicId = (typeof CHAT_TOPICS)[number]["id"];

export const CHAT_TOPIC_IDS = CHAT_TOPICS.map((t) => t.id) as [ChatTopicId, ...ChatTopicId[]];

export const MAX_TOPICS_PER_MESSAGE = 2;
export const GENERIC_QUESTION_MAX_CHARS = 150;

export function renderTopicsForRouter(): string {
  return ["Chat topics (id: what the customer asks about):", ...CHAT_TOPICS.map((t) => `- ${t.id}: ${t.asks}`)].join("\n");
}

const GENERIC_QUESTION_MAX_DIGITS = 3;
const ANY_DIGIT = /\p{Nd}/gu;
const WEB_ADDRESS = new RegExp(`https?:|www\\.|${EMAIL_OR_DOMAIN_IN_TEXT.source}`, "i");

function tooManyDigits(text: string): boolean {
  return (text.match(ANY_DIGIT) ?? []).length > GENERIC_QUESTION_MAX_DIGITS;
}

export function cleanGenericQuestion(text: string): string | null {
  const q = text.trim();
  if (!q || q.length > GENERIC_QUESTION_MAX_CHARS || /[\r\n]/.test(q)) return null;
  if (q.includes("@") || tooManyDigits(q) || WEB_ADDRESS.test(q)) return null;
  if (maskSensitive(q) !== q) return null;
  return q;
}

export type RouteTags = { topics: ChatTopicId[]; generic_question: string | null };

const isChatTopicId = (id: string): id is ChatTopicId => (CHAT_TOPIC_IDS as readonly string[]).includes(id);

export function tagsFromRouter(route: { flags: readonly string[]; topics: readonly string[]; generic_question: string }): RouteTags | null {
  if (route.flags.length > 0) return null;
  const given = route.topics;
  if (given.length > MAX_TOPICS_PER_MESSAGE || new Set(given).size !== given.length) return null;
  const topics = given.filter(isChatTopicId);
  if (topics.length === 0) return null;
  return { topics, generic_question: topics.includes("other") ? cleanGenericQuestion(route.generic_question) : null };
}
