import { fromMarkdown } from "mdast-util-from-markdown";
import { findClaims, namesMedicalCondition } from "@/lib/claims";
import { aiLinkAllowed } from "./ai-reply-links";

export const CHECKER_RULES = [
  { id: "stop", description: "The model finished its answer: it did not refuse, run out of room or stop for another reason." },
  { id: "claims", description: "No medical claim and no medical condition named. A hit sends the health Fixed reply and hands the chat to the team." },
  { id: "format", description: "No headings, tables, code, images or HTML: only paragraphs, lists, bold and links." },
  { id: "length", description: "Between 1 and 900 characters, not counting link targets." },
  {
    id: "price",
    description:
      "Every amount of money ($99, S$99, SGD 99, 99 dollars, $129k) is one the Chat knowledge or a lookup of this turn gives, and an amount next to off, discount, voucher, rebate or free only as the knowledge words it.",
  },
  {
    id: "link",
    description:
      "Every link is named, [words](target), and goes to exactly a page the Chat knowledge links to or a tracking link from a lookup of this turn. No reference-style link, no bare web address, and a domain or email address only as the Chat knowledge writes it.",
  },
] as const;

export type CheckerRuleId = (typeof CHECKER_RULES)[number]["id"];

export type CheckResult = { ok: true } | { ok: false; rule: CheckerRuleId };

export type CheckInput = {
  stopReason: string | null;
  knowledge: { text: string; links: readonly string[] };
  toolResults: readonly string[];
};

export const AI_REPLY_MAX_CHARS = 900;

type MdNode = { type: string; value?: string; url?: string; children?: MdNode[] };

const NAMED_LINK = /\[([^\]]*)\]\(([^)\s]*)\)/g;
const WEB_ADDRESS = /\b[a-z][a-z0-9+.-]*:\/\/|\bwww\./i;
const EMAIL = /[\w.+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;
const DOMAIN = /(?<![\w@.-])(?:[a-z0-9-]+\.)+[a-z]{2,}(?![\w-])(?:\/[^\s)\]]*)?/gi;
const TRAILING_PUNCTUATION = /[.,;:!?'"]+$/;
const FORMAT_NODES = new Set(["heading", "code", "html", "image", "imageReference"]);
const LINK_NODES = new Set(["definition", "linkReference", "footnoteReference", "footnoteDefinition"]);

const MONEY_BEFORE = /(?:\bUS\$|\bS\$|\bSGD|\$|＄)\s?(\d[\d,]*(?:\.\d+)?)(\s?k\b)?/gi;
const MONEY_AFTER = /(?<![\d.,$＄])(\d[\d,]*(?:\.\d+)?)(\s?k)?\s?(?:dollars?\b|SGD\b|bucks\b)/gi;
const DEAL_AFTER = /^[^.!?\n]{0,25}?\b(off|discount|voucher|rebate|free)/i;
const DEAL_BEFORE = /\b(off|discount|voucher|rebate|free)[a-z]*\b[^.!?\n]{0,25}$/i;

type Money = { amount: number; deal: string | null };

function moneyIn(text: string): Money[] {
  const found: Money[] = [];
  for (const re of [MONEY_BEFORE, MONEY_AFTER]) {
    for (const m of text.matchAll(re)) {
      const amount = Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
      const end = (m.index ?? 0) + m[0].length;
      const deal = DEAL_AFTER.exec(text.slice(end, end + 40))?.[1] ?? DEAL_BEFORE.exec(text.slice(Math.max(0, (m.index ?? 0) - 40), m.index))?.[1];
      found.push({ amount, deal: deal ? deal.toLowerCase() : null });
    }
  }
  return found;
}

const moneyKey = (m: Money) => `${m.amount}|${m.deal ?? ""}`;

function breaksPrice(text: string, input: CheckInput): boolean {
  const sources = [input.knowledge.text, ...input.toolResults].flatMap(moneyIn);
  const amounts = new Set(sources.map((m) => m.amount));
  const deals = new Set(sources.filter((m) => m.deal).map(moneyKey));
  return moneyIn(text).some((m) => !amounts.has(m.amount) || (m.deal !== null && !deals.has(moneyKey(m))));
}

const textOf = (node: MdNode): string => node.value ?? (node.children ?? []).map(textOf).join("");

function addressesIn(text: string): string[] {
  const emails = [...text.matchAll(EMAIL)].map((m) => m[0]);
  const rest = text.replace(EMAIL, " ");
  return [...emails, ...[...rest.matchAll(DOMAIN)].map((m) => m[0].replace(TRAILING_PUNCTUATION, ""))];
}

function looksLikeAddress(words: string): boolean {
  return WEB_ADDRESS.test(words) || addressesIn(words).length > 0 || /^\/\S*$/.test(words.trim());
}

function breaksFormat(text: string, tree: MdNode): boolean {
  const lines = text.split("\n").some((line) => {
    const l = line.trim();
    return l.startsWith("#") || /^\|.*\|$/.test(l) || l.startsWith("```") || l.startsWith("~~~");
  });
  const nodes = (n: MdNode): boolean => FORMAT_NODES.has(n.type) || (n.children ?? []).some(nodes);
  return lines || /<\/?[a-z!][^>]*>/i.test(text) || /```/.test(text) || nodes(tree);
}

function breaksLinks(tree: MdNode, input: CheckInput): boolean {
  const known = input.knowledge.text.toLowerCase();
  const loose = (value: string) =>
    WEB_ADDRESS.test(value) || value.includes("](") || addressesIn(value).some((a) => !known.includes(a.toLowerCase()));
  const walk = (n: MdNode): boolean => {
    if (LINK_NODES.has(n.type)) return true;
    if (n.type === "link") {
      const words = textOf(n);
      return !words.trim() || words.includes("[") || looksLikeAddress(words) || !aiLinkAllowed(n.url ?? "", input.knowledge.links, input.toolResults);
    }
    if ((n.type === "text" || n.type === "inlineCode") && loose(n.value ?? "")) return true;
    return (n.children ?? []).some(walk);
  };
  return walk(tree);
}

export function checkAiReply(text: string, input: CheckInput): CheckResult {
  if (input.stopReason !== "end_turn") return { ok: false, rule: "stop" };
  if (findClaims(text).length > 0 || namesMedicalCondition(text)) return { ok: false, rule: "claims" };
  const tree = fromMarkdown(text) as MdNode;
  if (breaksFormat(text, tree)) return { ok: false, rule: "format" };
  const visible = text.replace(NAMED_LINK, "$1").trim();
  if (visible.length < 1 || visible.length > AI_REPLY_MAX_CHARS) return { ok: false, rule: "length" };
  if (breaksPrice(text, input)) return { ok: false, rule: "price" };
  if (breaksLinks(tree, input)) return { ok: false, rule: "link" };
  return { ok: true };
}
