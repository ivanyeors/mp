import { interpolateServiceCopy, type ServiceCopyValues } from "@/lib/pricing/service-copy";

export const POLICY_LAST_UPDATED = "14 December 2026";

export type ProductWarranty = {
  id: string;
  name: string;
  tagline: string;
  fillingsWarranty: string;
  refundPolicy: string;
  adjustmentPolicy: string;
  highlights: string[];
};

export const PRODUCT_WARRANTIES: ProductWarranty[] = [
  {
    id: "basic",
    name: "Basic Mpillow",
    tagline: "Ergonomic support with modular care",
    fillingsWarranty: "No long-term fillings warranty",
    refundPolicy: "No refunds",
    adjustmentPolicy: "{readjustmentFee} per adjustment, paid in person at your visit",
    highlights: [
      "Instead of a refund: upgrade to Premium Mpillow by paying the price difference, or come back for a readjustment",
      "Upgrades are verified in person: bring your pillow in its original vacuum and laundry bags",
      "Size exchanges within 2 weeks, in person (see Exchange policy)",
    ],
  },
  {
    id: "premium",
    name: "Premium Mpillow",
    tagline: "Fully customised to your measurements",
    fillingsWarranty: "10-year fillings warranty",
    refundPolicy: "No refunds",
    adjustmentPolicy: "1 free adjustment within {freeWindowDays} days, then {readjustmentFee} per visit, paid in person",
    highlights: [
      "Instead of a refund: a readjustment, or a free conversion into an Mbolster using its current fillings",
      "Complimentary stuffing during re-adjustments (accessories excluded)",
      "Within the 10-year warranty: {readjustmentFee} per adjustment, including filling changes, paid in person at your visit",
    ],
  },
  {
    id: "mbolster",
    name: "Mbolster",
    tagline: "Modular, washable bolster for side sleepers",
    fillingsWarranty: "10-year fillings warranty",
    refundPolicy: "No refunds",
    adjustmentPolicy: "No readjustment needed: change the firmness yourself at home",
    highlights: [
      "Same modular fillings technology as Mpillow",
      "100% washable components for long-term hygiene",
      "Size exchanges follow the same 2-week in-person policy",
    ],
  },
];

export const CHAT_LINK = "chat:";


export type ShippingLine = { text: string; chat?: string };

export const SHIPPING_POLICY: ShippingLine[] = [
  { text: "Orders are processed within **3 to 5 business days** (excluding weekends and public holidays) after your order confirmation email." },
  { text: "If you need us to configure your pillow more accurately, please check your order against the measurement form you submitted." },
  { text: "You will receive a notification with a tracking number once your shipment is on the way." },
  { text: "Customised and configured Mpillows require an **extra day** for fulfilment." },
  { text: "You will receive another notification when your order has shipped." },
  {
    text: "We ship from Singapore through our courier partners to every country in the delivery checker below. Delivery rates depend on your address and are shown at checkout — or check yours below.",
    chat: "We ship from Singapore through our courier partners to every country in our [delivery checker](/shipping-refund-policies). Delivery rates depend on your address and are shown at checkout, or check yours in the [delivery checker](/shipping-refund-policies).",
  },
];

export const NO_REFUND_POLICY =
  "We **do not offer refunds on any product**. Pillows and bolsters are personal sleep products, fitted and customised to you, so we can't take them back for money. If yours isn't right, here is what we can do instead.";

export type RefundAlternative = { name: string; paragraphs: string[] };

export const REFUND_ALTERNATIVES: RefundAlternative[] = [
  {
    name: "Basic Mpillow",
    paragraphs: [
      "**No refunds**, for hygiene reasons. Instead, you can:",
      "**Upgrade to a Premium Mpillow** by paying the price difference. Schedule an appointment via our [Contact Us](/support) page and bring your pillow in its original vacuum bag and laundry bag to our service centre for verification.",
      "**Or come back for a readjustment**, {readjustmentFee} per session, paid in person at your visit. [Book a readjustment](/appointments?type=readjustment).",
    ],
  },
  {
    name: "Premium Mpillow",
    paragraphs: [
      "**No refunds**, because each Premium Mpillow is customised to you. Instead, you can:",
      "**Come back for a readjustment.** One free adjustment within {freeWindowDays} days, then {readjustmentFee} per visit, paid in person at your visit. [Book a readjustment](/appointments?type=readjustment).",
      "**Or convert it into an Mbolster** using its current fillings, free of charge. [Chat with us](chat:) or [contact us](/support) to arrange it.",
    ],
  },
  {
    name: "Mbolster",
    paragraphs: [
      "**No refunds**, for hygiene and customisation reasons.",
      "An Mbolster needs no readjustment visit and there is no readjustment fee. You can change its firmness yourself at home by adding or removing fillings.",
    ],
  },
];

export const REFUND_HELP = "Not sure which option suits you? [Chat with us](chat:) or email [sleep@mpillow.com](mailto:sleep@mpillow.com).";

export const ACCESSORIES_WARRANTY: string[] = [
  "Mpillow covers, cases, and inner protectors carry a **one-week manufacturer defect warranty** from the date you receive the product. This covers manufacturing defects only — not wear from normal use or improper care.",
  "For fillings that compress over time, see our [Mpillow Care](/mp-care) guide on fluffing and maintenance before requesting a warranty adjustment.",
];

export type PolicyPart =
  | { kind: "text"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "link"; text: string; href: string };

const MARKUP = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function parsePolicyText(text: string): PolicyPart[] {
  const parts: PolicyPart[] = [];
  let at = 0;
  for (const m of text.matchAll(MARKUP)) {
    if (m.index > at) parts.push({ kind: "text", text: text.slice(at, m.index) });
    parts.push(m[1] != null ? { kind: "strong", text: m[1] } : { kind: "link", text: m[2], href: m[3] });
    at = m.index + m[0].length;
  }
  if (at < text.length) parts.push({ kind: "text", text: text.slice(at) });
  return parts;
}

export function policyTextForChat(text: string, values: ServiceCopyValues): string {
  return parsePolicyText(interpolateServiceCopy(text, values))
    .map((p) => (p.kind === "link" && p.href.startsWith("/") ? `[${p.text}](${p.href})` : p.text))
    .join("");
}

export function returnsWarrantyForChat(values: ServiceCopyValues): string {
  const t = (s: string) => policyTextForChat(s, values);
  const lines = [
    "Shipping:",
    ...SHIPPING_POLICY.map((line) => `- ${t(line.chat ?? line.text)}`),
    "",
    `No-refund policy: ${t(NO_REFUND_POLICY)}`,
    ...REFUND_ALTERNATIVES.flatMap((a) => [`${a.name}:`, ...a.paragraphs.map((p) => `- ${t(p)}`)]),
    "",
    "Warranty and adjustments by product:",
    ...PRODUCT_WARRANTIES.map(
      (p) =>
        `- ${p.name}: ${t(p.fillingsWarranty)}. ${t(p.refundPolicy)}. Adjustments: ${t(p.adjustmentPolicy)}. ${p.highlights.map(t).join(". ")}.`,
    ),
    ...ACCESSORIES_WARRANTY.map((s) => `- ${t(s)}`),
    "",
    "The full policy page: [Returns & Warranty](/shipping-refund-policies).",
  ];
  return lines.join("\n");
}
