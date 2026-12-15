import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { MPILLOW_FACTS } from "@/lib/ai/mpillow-facts";
import { pillowPromises } from "@/lib/configurator/review-promises";
import { CHECKUP_EMAIL_COPY } from "@/lib/email/aftercare";
import { FAQ_DEFAULTS } from "@/lib/faq/defaults";
import { enUS } from "@/lib/i18n/messages/en-US";
import { zhCN } from "@/lib/i18n/messages/zh-CN";
import { PAGE_FAQ_DEFAULTS } from "@/lib/page-faq/defaults";
import { noRefundAlternatives } from "@/lib/policy/no-refund-alternatives";

const READJUST = /re-?adjust|复调|重新调校|调整/i;
const FEE_NAMED = /\{(copy\.)?readjustmentFee\}|re-?adjustment fees?|复调费/i;
const FEE_NEAR_READJUST =
  /\{fee\}|\{\{4\}\}|(?:S\$|SGD\s?|\$)\s?\d|\bfees?\b|\bcharged?\b|\bcosts?\b|\bper (visit|session|adjustment)\b|收费|(?<!免)费用|每次/i;
const NO_FEE = /nothing is charged|no extra charge|free of charge|at no charge|no (re-?adjustment )?fee|nothing to pay|不收取(任何)?费用|不收取|免费提供/gi;
const IN_PERSON = /paid in person|paid in store|现场支付|到店支付/i;
const ONLINE =
  /pay(ing)? online|paid online|pay and book|at checkout|\b(pay|paid|charged?|payable|due)\s+(when|while|on)\s+(you\s+)?book(ing)?\b|\bor when (you )?book(ing)?\b|pay now|在线支付|网上支付|线上支付|结账时|预约时(支付|付款|付费)/i;
const NOTHING_AT_BOOKING = /nothing is charged when (you )?book(ing)?\b|no charge when (you )?book(ing)?\b|预约时不收取任何费用/gi;

export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?;。！？；])\s*|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function feeCopyProblems(text: string): string[] {
  const out: string[] = [];
  const all = sentences(text);
  all.forEach((s, i) => {
    const nearReadjust = all.slice(Math.max(0, i - 1), i + 2).some((n) => READJUST.test(n));
    const charged = s.replace(NO_FEE, " ");
    const mentionsFee = FEE_NAMED.test(charged) || (READJUST.test(charged) && FEE_NEAR_READJUST.test(charged));
    if (mentionsFee && !IN_PERSON.test(s)) out.push(`fee without "paid in person": ${s}`);
    if (nearReadjust && ONLINE.test(s.replace(NOTHING_AT_BOOKING, " "))) {
      out.push(`online payment beside a re-adjustment: ${s}`);
    }
  });
  return out;
}

const OLD_COMMITMENT_EN =
  "We offer a one-time complimentary visit within the initial {freeWindowDays} days post-purchase. Beyond this period or for additional adjustments, a re-adjustment fee of {readjustmentFee} applies. Stuffing is provided for free during re-adjustments (excluding other accessories/components).";
const OLD_COMMITMENT_ZH =
  "购买后 {freeWindowDays} 天内提供一次免费到店调整。超过 {freeWindowDays} 天或需要额外调整，将收取 {readjustmentFee} 复调费用。";

const MUST_FLAG = [
  OLD_COMMITMENT_EN,
  OLD_COMMITMENT_ZH,
  "All products are backed by a 10-year warranty on stuffing. To avail, bring your pillow in for re-adjustment (readjustment fees apply).",
  "所有产品填充物均享有 10 年保固（复调费用另计）。",
  "Re-adjustment: one free visit within {freeWindowDays} days of purchase for Premium Mpillow, then {readjustmentFee} per visit",
  "A re-adjustment is a paid visit: {fee}, paid when you book.",
  "Re-adjustments at $30 per visit, at our service centre",
  "Book your re-adjustment and pay online in a minute.",
  "Pay and book your re-adjustment.",
  "Your re-adjustment is paid at checkout.",
  "Stuffing is provided at no extra charge during re-adjustments, which cost {readjustmentFee} per visit.",
  "将收取 {readjustmentFee} 复调费用，复调时填充物免费提供。",
  "复调需在预约时付款。",
  "预约时付费即可完成复调。",
  "Re-adjustments are charged when you book.",
  "Pay when booking your re-adjustment.",
  "Your re-adjustment fee is paid in person or when you book.",
];
const MUST_PASS = [
  "Beyond this period, or for additional adjustments, the re-adjustment fee of {readjustmentFee} applies, paid in person at your visit.",
  "超过 {freeWindowDays} 天或需要额外调整，复调费用为 {readjustmentFee}，于到店时现场支付。",
  "An Mbolster needs no readjustment visit and there is no readjustment fee.",
  "Stuffing is provided at no extra charge during re-adjustments (accessories excluded).",
  "Book a re-adjustment for your pillow.",
  "Customers can book a re-adjustment visit to have their pillow's fit retuned.",
  "Upgrade to Mpillow Premium by paying the price difference.",
  "Nothing is charged when you book your re-adjustment; the {readjustmentFee} fee is paid in person at your visit.",
  "A re-adjustment that is not complimentary costs the re-adjustment fee, paid in person at the visit. Nothing is charged when booking it.",
  "复调预约时不收取任何费用。{fee} 的费用于到店时现场支付。",
];
for (const text of MUST_FLAG) assert.ok(feeCopyProblems(text).length > 0, `fee-copy rule misses: ${text}`);
for (const text of MUST_PASS) assert.deepEqual(feeCopyProblems(text), [], `fee-copy rule over-matches: ${text}`);

function collectStrings(value: unknown, path: string, out: Array<[string, string]>) {
  if (typeof value === "string") out.push([path, value]);
  else if (Array.isArray(value)) value.forEach((item, i) => collectStrings(item, `${path}[${i}]`, out));
  else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) collectStrings(item, `${path}.${key}`, out);
  }
}

const LEGACY_PAID_ONLINE = /\.slides\.bookAppointment\.readjust\.(confirmingTitle|confirmingSlow|confirmedPaid|rescheduleTitle|rescheduleBody|expiredTitle|expiredBody|bookAgain)$/;

const sources: Array<[string, unknown]> = [
  ["en-US", enUS],
  ["zh-CN", zhCN],
  ["FAQ_DEFAULTS", FAQ_DEFAULTS],
  ["PAGE_FAQ_DEFAULTS", PAGE_FAQ_DEFAULTS],
  ["MPILLOW_FACTS", MPILLOW_FACTS],
  [
    "noRefundAlternatives",
    (["basic", "premium", null] as const).map((tier) => noRefundAlternatives({ productType: "pillow", tier })),
  ],
  ["CHECKUP_EMAIL_COPY.fee_line", CHECKUP_EMAIL_COPY.fields.fee_line.default],
  [
    "pillowPromises",
    ["basic", "premium"].map((tier) =>
      pillowPromises(tier, { readjustmentFee: 30, policy: { freeVisits: 1, freeWindowDays: 60 } }),
    ),
  ],
];

const problems: string[] = [];
for (const [name, value] of sources) {
  const strings: Array<[string, string]> = [];
  collectStrings(value, name, strings);
  for (const [path, text] of strings) {
    if (LEGACY_PAID_ONLINE.test(path)) continue;
    for (const p of feeCopyProblems(text)) problems.push(`${path}: ${p.slice(0, 160)}`);
  }
}

const JSX_COPY = ["components/marketing/returns-warranty-page.tsx", "components/mp-care/care-ritual.tsx"];
for (const rel of JSX_COPY) {
  const source = readFileSync(join(process.cwd(), rel), "utf8")
    .replace(/\{copy\.(\w+)\}/g, "{$1}")
    .replace(/\{" "\}/g, " ");
  const literals = [...source.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((m) => m[1]);
  const jsxText = source
    .replace(/"(?:[^"\\\n]|\\.)*"/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, " ");
  for (const text of [...literals, jsxText]) {
    for (const p of feeCopyProblems(text)) problems.push(`${rel}: ${p.slice(0, 160)}`);
  }
}

assert.deepEqual(
  problems,
  [],
  `customer copy that states the re-adjustment fee must say it is paid in person at the visit (ADR 0064):\n${problems.join("\n")}\n`,
);
console.log("service-copy.check.ts: ok");
