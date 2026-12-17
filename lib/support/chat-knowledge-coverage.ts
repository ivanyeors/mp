import type { ChatKnowledge } from "./chat-knowledge";

export type CommonTopic = { id: string; label: string; match: RegExp };

const NEARBY_WORDS = 6;

function near(a: string, b: string): RegExp {
  const gap = `(?:\\W+\\w+){0,${NEARBY_WORDS}}?\\W+`;
  return new RegExp(`\\b(?:${a})\\b${gap}(?:${b})\\b|\\b(?:${b})\\b${gap}(?:${a})\\b`, "i");
}

export const COMMON_TOPICS: CommonTopic[] = [
  {
    id: "delivery-fees",
    label: "delivery fees",
    match: /\b(delivery|shipping|courier) (fees?|costs?|charges?|rates?)\b|\bfree (delivery|shipping)\b/i,
  },
  {
    id: "self-collection",
    label: "self-collection",
    match:
      /\bself[- ]?collect\w*|\b(I|you|customers?) (can |may )?(pick|collect)(ing)?( up)? (\w+ ){0,3}?(from|at) (our|the) (studio|office|showroom|store|shop|service centre)\b|\bcollect (it|them|your order) (yourself|in person)\b/i,
  },
  {
    id: "overseas-shipping",
    label: "overseas shipping",
    match: /\boverseas\b|\binternational(ly)?\b|\boutside singapore\b|\bother countries\b/i,
  },
  {
    id: "payment-methods",
    label: "payment methods",
    match: /\bpayment (methods?|options?)\b|\bpaynow\b|\bcredit cards?\b|\bdebit cards?\b|\bpay (by|with)\b/i,
  },
  { id: "instalments", label: "instalments", match: /\binstal{1,2}ments?\b|\bpay later\b|\bpaylater\b/i },
  { id: "promo-codes", label: "promo codes", match: /\bpromo(tion(al)?)? codes?\b|\bdiscount codes?\b|\bcoupons?\b|\bvouchers?\b/i },
  {
    id: "points",
    label: "earning and spending points",
    match: /\b(earn|spend|redeem|use)(s|ing|ed)? (\w+ ){0,2}points\b|\bpoints? (are|is) (earned|redeemed|spent)\b/i,
  },
  { id: "walk-ins", label: "walk-ins", match: /\bwalk[- ]?ins?\b|\bwithout (an? )?(appointment|booking)\b/i },
  { id: "child-fitting", label: "a fitting for a child", match: near("child|children|kids?", "fittings?|measur\\w*|appointments?") },
  { id: "gift-fitting", label: "a fitting as a gift", match: near("gift(?:s|ed|ing)?", "fittings?|vouchers?|appointments?") },
];

const FAQ_SECTIONS = new Set(["faq", "product-faq"]);

export function uncoveredTopics(knowledge: Pick<ChatKnowledge, "sections">): CommonTopic[] {
  const faqText = knowledge.sections
    .filter((s) => FAQ_SECTIONS.has(s.id))
    .map((s) => s.text)
    .join("\n");
  return COMMON_TOPICS.filter((t) => !t.match.test(faqText));
}
