import { fromMarkdown } from "mdast-util-from-markdown";
import { findClaims, namesMedicalCondition } from "@/lib/claims";
import { aiLinkAllowed, aiLinkPath, isTrackingWords } from "./ai-reply-links";

export const CHECKER_RULES = [
  {
    id: "stop",
    description:
      "The model finished its answer, or stopped only to call a tool this request offered: it did not refuse, run out of room or stop for another reason.",
  },
  {
    id: "claims",
    description:
      "No medical claim and no medical condition named. A hit discards the answer and hands the chat to the team: with the health Fixed reply, or, when the Expert was already handing the chat off, with the Expert's reason and no reply.",
  },
  {
    id: "no_orders",
    description:
      "On a turn where the chat could look up the customer's orders but did not, never says the customer has no orders or that an order can't be found or doesn't exist: the chat may not see every order. A hit sends the Fixed reply for an order the chat cannot see and hands the chat to the team.",
  },
  { id: "format", description: "No headings, tables, code, images or HTML: only paragraphs, lists, bold and links." },
  { id: "length", description: "Between 1 and 900 characters, not counting link targets; a merged two-part reply between 1 and 1,500." },
  {
    id: "price",
    description:
      "Every amount of money ($99, S$99, SGD 99, 99 dollars, $129k) and every percentage is one the Chat knowledge or a lookup of this turn gives, and a deal ($20 off, a discount of $20, a $20 voucher) only as the knowledge states it.",
  },
  {
    id: "link",
    description:
      "Every link is named, [words](target), and goes to exactly a page the Chat knowledge links to, or is worded Track your parcel and goes to exactly a tracking link from this turn's order lookup or an earlier AI reply in this chat. No reference-style link, no bare web address, and a domain or email address other than mpillow.com only as the Chat knowledge writes it.",
  },
  {
    id: "no_new_facts",
    description:
      "A merged two-part reply only: every number as written, $ amount, percentage, date, month and weekday, time unit (3 working days, a week), vague amount (a few, several), link target, email address and phone number in it appears in one of the two checked answers. A hit sends the two answers as they are.",
  },
] as const;

export type CheckerRuleId = (typeof CHECKER_RULES)[number]["id"];

export const isCheckerRule = (id: string): id is CheckerRuleId => CHECKER_RULES.some((r) => r.id === id);

export type CheckResult = { ok: true } | { ok: false; rule: CheckerRuleId };

export type CheckInput = {
  stopReason: string | null;
  knowledge: { text: string; links: readonly string[] };
  toolResults: readonly string[];
  trackingUrls?: readonly string[];
  noOrdersRule?: boolean;
  toolCalls?: readonly string[];
  offeredTools?: readonly string[];
  maxChars?: number;
  answers?: readonly string[];
};

export function stoppedCleanly(input: Pick<CheckInput, "stopReason" | "toolCalls" | "offeredTools">): boolean {
  if (input.stopReason === "end_turn") return (input.toolCalls ?? []).length === 0;
  if (input.stopReason !== "tool_use") return false;
  const calls = input.toolCalls ?? [];
  return calls.length > 0 && calls.every((name) => (input.offeredTools ?? []).includes(name));
}

export const AI_REPLY_MAX_CHARS = 900;
export const COMPOSED_REPLY_MAX_CHARS = 1500;

const NOT = String.raw`(?:n't|n’t|\s+not)`;
const ORDER_NOUNS = "details?|status|confirmations?|numbers?|limits?|minimums?|tracking|links?|emails?|history|pages?|forms?|updates?|summary|receipts?|dates?";
const OBJECT_END = String.raw`(?!['’]s\b)(?!\s+(?:${ORDER_NOUNS})\b)(?!\s+(?:here|from\s+here|(?:in|from)\s+(?:this|the)\s+chat)\b)`;
const ORDER_OBJECT = String.raw`(?:(?:any|an|that|this|the|your|those)\s+)?(?:[\w-]+\s+){0,2}?orders?\b${OBJECT_END}`;
const ON_ACCOUNT = String.raw`(?:\s+(?:on|under|in|for|with|linked\s+to|against)\s+(?:your|this|that|the)\s+(?:account|email|e-mail|address|name|profile|records?)\b|\s+(?:for\s+you|with\s+us)\b)`;
const CLAUSE_END = String.raw`(?:${ON_ACCOUNT}|(?:\s+(?:yet|at\s+all))?(?=\s*(?:[.,!?]|$)))`;
const NO_ORDERS = [
  String.raw`\b(?:you(?:'ve|’ve|\s+have)?|i\s+(?:see|found|can\s+see|can\s+find))\s+(?:no|zero)\s+(?:[\w-]+\s+)?orders?${CLAUSE_END}`,
  String.raw`\bthere(?:'s|’s|\s+is|\s+are|\s+was|\s+were)\s+no\s+(?:[\w-]+\s+)?orders?${ON_ACCOUNT}`,
  String.raw`\bthere\s+(?:is|are|was|were)${NOT}\s+any\s+(?:[\w-]+\s+)?orders?${ON_ACCOUNT}`,
  String.raw`\bwe(?:'ve|’ve|\s+have)?\s+no\s+(?:[\w-]+\s+)?orders?${ON_ACCOUNT}`,
  String.raw`\b(?:you|we)\s+(?:do|did)${NOT}\s+have\s+any\s+(?:[\w-]+\s+)?orders?${CLAUSE_END}`,
  String.raw`\byou\s+(?:have|had)${NOT}\s+(?:placed|made)\s+any\s+(?:[\w-]+\s+)?orders?${CLAUSE_END}`,
  String.raw`\b(?:can't|can’t|cannot|can\s+not|could${NOT}|unable\s+to|(?:was|were)${NOT}\s+able\s+to|(?:do|did)${NOT})\s+(?:find|locate|see)\s+${ORDER_OBJECT}`,
  String.raw`\borders?\s+(?:does|do|did)${NOT}\s+exist`,
  String.raw`\bno\s+(?:[\w-]+\s+){0,2}?orders?\s+(?:(?:was|were|is|are|could\s+be|can\s+be)\s+)?(?:found|located|on\s+(?:file|record|your\s+account)|under\b)`,
  String.raw`\b(?:no\s+|(?:do|did)${NOT}\s+have\s+(?:any|a)\s+)record\s+of\s+(?:(?:any|an|that|this|the|your|those)\s+)?(?:[\w-]+\s+)?orders?${CLAUSE_END}`,
].map((p) => new RegExp(p, "i"));

export const saysNoOrders = (text: string): boolean => NO_ORDERS.some((re) => re.test(text.replace(/\s+/g, " ")));

type MdNode = { type: string; value?: string; url?: string; children?: MdNode[] };

const NAMED_LINK = /\[([^\]]*)\]\(([^)\s]*)\)/g;
const WEB_ADDRESS = /\b[a-z][a-z0-9+.-]*:\/\/|\bwww\./i;
const SITE_DOMAIN = /(?<![\w.@-])(?:www\.)?mpillow\.com(?![\w/@-]|\.\w)/gi;
const SITE_DOMAIN_ANYWHERE = new RegExp(SITE_DOMAIN.source, "i");
const EMAIL = /[\w.+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;
const DOMAIN = /(?<![\w-])(?:[A-Za-z0-9-]+\.)+([A-Za-z]{2,})(?![\w-])(\/[^\s)\]]*)?/g;
const COMMON_TLDS = new Set(["com", "net", "org", "sg", "co", "io", "me", "app", "shop", "store", "info", "biz", "xyz", "example", "my", "cn", "hk", "uk", "us", "au"]);
const TRAILING_PUNCTUATION = /[.,;:!?'"]+$/;
const FORMAT_NODES = new Set(["heading", "code", "html", "image", "imageReference"]);
const LINK_NODES = new Set(["definition", "linkReference", "footnoteReference", "footnoteDefinition"]);
const BLOCK_NODES = new Set(["paragraph", "heading", "tableCell"]);

const MONEY_BEFORE = /(?:\bUS\$|\bS\$|\bSGD|\$|＄)\s?(\d[\d,]*(?:\.\d+)?)(\s?k\b)?/gi;
const MONEY_AFTER = /(?<![\d.,$＄])(\d[\d,]*(?:\.\d+)?)(\s?k)?\s?(?:dollars?\b|SGD\b|bucks\b)/gi;
const DEAL_AFTER = /^\s*(off|discount|voucher|rebate|credit)s?\b/i;
const DEAL_BEFORE = /\b(discount|voucher|rebate|credit)s?\s+of\s+$/i;
const PERCENT = /(?<![\d.])(\d+(?:\.\d+)?)\s?(?:%|percent\b|per\s?cent\b)/gi;

const textOf = (node: MdNode): string => node.value ?? (node.children ?? []).map(textOf).join("");

function blockTexts(markdown: string): string[] {
  const out: string[] = [];
  const walk = (n: MdNode) => (BLOCK_NODES.has(n.type) ? out.push(textOf(n)) : (n.children ?? []).forEach(walk));
  walk(fromMarkdown(markdown) as MdNode);
  return out;
}

type Money = { amount: number; deal: string | null };

function moneyIn(text: string): Money[] {
  const found: Money[] = [];
  for (const re of [MONEY_BEFORE, MONEY_AFTER]) {
    for (const m of text.matchAll(re)) {
      const amount = Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
      const at = m.index ?? 0;
      const deal = DEAL_AFTER.exec(text.slice(at + m[0].length))?.[1] ?? DEAL_BEFORE.exec(text.slice(0, at))?.[1];
      found.push({ amount, deal: deal ? deal.toLowerCase() : null });
    }
  }
  return found;
}

const dealsIn = (text: string): string[] => moneyIn(text).flatMap((m) => (m.deal ? [`${m.amount}|${m.deal}`] : []));
const percentsIn = (text: string): number[] => [...text.matchAll(PERCENT)].map((m) => Number(m[1]));

function breaksPrice(blocks: string[], input: CheckInput): boolean {
  const sources = [...blockTexts(input.knowledge.text), ...input.toolResults];
  const amounts = new Set(sources.flatMap(moneyIn).map((m) => m.amount));
  const deals = new Set(sources.flatMap(dealsIn));
  const percents = new Set(sources.flatMap(percentsIn));
  return blocks.some(
    (b) => moneyIn(b).some((m) => !amounts.has(m.amount)) || dealsIn(b).some((d) => !deals.has(d)) || percentsIn(b).some((p) => !percents.has(p)),
  );
}

function sentenceSlip(m: RegExpMatchArray, text: string): boolean {
  const end = (m.index ?? 0) + m[0].length;
  return !m[2] && /^[A-Z][a-z]+$/.test(m[1]) && !COMMON_TLDS.has(m[1].toLowerCase()) && /^ [a-z]/.test(text.slice(end));
}

function addressesIn(text: string): string[] {
  const rest = text.replace(SITE_DOMAIN, " ");
  const emails = [...rest.matchAll(EMAIL)].map((m) => m[0]);
  const plain = rest.replace(EMAIL, " ");
  const domains = [...plain.matchAll(DOMAIN)].filter((m) => !sentenceSlip(m, plain)).map((m) => m[0].replace(TRAILING_PUNCTUATION, ""));
  return [...emails, ...domains].map((a) => a.toLowerCase());
}

function looksLikeAddress(words: string): boolean {
  return WEB_ADDRESS.test(words) || SITE_DOMAIN_ANYWHERE.test(words) || addressesIn(words).length > 0 || /^\/\S*$/.test(words.trim());
}

function breaksFormat(text: string, tree: MdNode): boolean {
  const lines = text.split("\n").some((line) => {
    const l = line.trim();
    return l.startsWith("#") || /^\|.*\|$/.test(l) || l.startsWith("```") || l.startsWith("~~~");
  });
  const nodes = (n: MdNode): boolean => FORMAT_NODES.has(n.type) || (n.children ?? []).some(nodes);
  return lines || /<\/?[a-z!][^>]*>/i.test(text) || /```/.test(text) || nodes(tree);
}

function breaksLinks(tree: MdNode, blocks: string[], input: CheckInput): boolean {
  const known = new Set([input.knowledge.text, ...blockTexts(input.knowledge.text)].flatMap(addressesIn));
  const loose = (value: string) =>
    WEB_ADDRESS.test(value.replace(SITE_DOMAIN, " ")) || value.includes("](") || addressesIn(value).some((a) => !known.has(a));
  const walk = (n: MdNode): boolean => {
    if (LINK_NODES.has(n.type)) return true;
    if (n.type === "link") {
      const words = textOf(n);
      const url = n.url ?? "";
      if (aiLinkPath(url) === null && !isTrackingWords(words)) return true;
      return !words.trim() || words.includes("[") || looksLikeAddress(words) || !aiLinkAllowed(url, input.knowledge.links, input.trackingUrls ?? []);
    }
    return (n.children ?? []).some(walk);
  };
  return walk(tree) || blocks.some((b) => loose(b) || loose(b.replace(/[*_~]/g, "")));
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const SHORT_DATES: Record<string, string> = {
  jan: "january", feb: "february", mar: "march", apr: "april", jun: "june", jul: "july", aug: "august",
  sep: "september", sept: "september", oct: "october", nov: "november", dec: "december",
  mon: "monday", tue: "tuesday", tues: "tuesday", wed: "wednesday", thu: "thursday", thur: "thursday", thurs: "thursday",
  fri: "friday", sat: "saturday", sun: "sunday",
};
const ORDINARY_WORDS = new Set(["jan", "mar", "dec", "mon", "wed", "sat", "sun"]);
const DATE_LEADS = new Set(["on", "by", "until", "from", "this", "next", "last"]);
const MAY_LEADS = new Set(["in", "by", "until", "from", "since", "of", "early", "mid", "late", "this", "next", "last", "during", "before", "after"]);
const DAY_WORDS = new Set(["today", "tonight", "tomorrow", "yesterday", "weekday", "weekdays", "weekend", "weekends"]);
const NUMBER_WORDS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty",
];
const TENS: Record<string, string> = { thirty: "30", forty: "40", fifty: "50", sixty: "60", seventy: "70", eighty: "80", ninety: "90", hundred: "100", thousand: "1000" };
const MULTIPLES: Record<string, string> = { once: "1", twice: "2", half: "0.5", dozen: "12", fortnight: "14" };
const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const PUNCTUATION_AROUND = /^[\s.,;:!?'"()[\]{}<>]+|[\s.,;:!?'"()[\]{}<>]+$/g;
const DAY_OR_YEAR = /^(?:[0-3]?\d(?:st|nd|rd|th)?|\d{4})$/i;
const CLOCK_TIME = /\b(\d{1,2}(?:[:.]\d{2})?)\s*([ap])\.?\s?m\b\.?/gi;
const TIME_UNIT = /\b(?:(working|business)\s+)?(minute|hour|day|week|fortnight|month|year)s?\b/gi;
const VAGUE = /\b(a\s+couple|a\s+few|several|a\s+(?:minute|day|week|fortnight|month|year)|an\s+hour)\b/gi;

type Word = { text: string; before?: string; after?: string; startsSentence: boolean };

const dayOrYear = (t: string | undefined) => t !== undefined && DAY_OR_YEAR.test(t);

function dateWord({ text, before, after, startsSentence }: Word): string | null {
  const w = text.toLowerCase();
  const lead = before?.toLowerCase();
  if (DAY_WORDS.has(w)) return w;
  if (w === "may") {
    const capitalised = text[0] === "M";
    const month = (capitalised && !startsSentence) || MAY_LEADS.has(lead ?? "") || dayOrYear(before) || dayOrYear(after);
    return month ? w : null;
  }
  if (MONTHS.includes(w) || WEEKDAYS.includes(w)) return w;
  const full = SHORT_DATES[w];
  if (!full) return null;
  if (!ORDINARY_WORDS.has(w)) return full;
  return dayOrYear(before) || dayOrYear(after) || DATE_LEADS.has(lead ?? "") ? full : null;
}

function wordsIn(plain: string): Word[] {
  const found = [...plain.matchAll(/[\p{L}\d]+/gu)];
  return found.map((m, i) => {
    const prev = found[i - 1];
    const gap = prev ? plain.slice(prev.index! + prev[0].length, m.index) : "";
    return { text: m[0], before: prev?.[0], after: found[i + 1]?.[0], startsSentence: !prev || /[.!?\n]/.test(gap) };
  });
}

function numberWord(word: string): string | null {
  const w = word.toLowerCase();
  const at = NUMBER_WORDS.indexOf(w);
  if (at >= 0) return String(at);
  return TENS[w] ?? MULTIPLES[w] ?? null;
}

function linkTargets(n: MdNode): string[] {
  return [...(n.type === "link" && n.url ? [n.url] : []), ...(n.children ?? []).flatMap(linkTargets)];
}

function factsIn(markdown: string): Set<string> {
  const tree = fromMarkdown(markdown) as MdNode;
  const facts = new Set<string>(linkTargets(tree).map((u) => `link:${u.replace(PUNCTUATION_AROUND, "").toLowerCase()}`));
  const visible = blockTexts(markdown).join("\n");
  for (const m of visible.matchAll(EMAIL)) facts.add(`email:${m[0].replace(PUNCTUATION_AROUND, "").toLowerCase()}`);
  const plain = visible.replace(EMAIL, " ");
  for (const m of moneyIn(plain)) facts.add(`money:${m.amount}`);
  for (const p of percentsIn(plain)) facts.add(`percent:${p}`);
  for (const m of plain.matchAll(NUMBER)) facts.add(`number:${m[0].replace(/,/g, "")}`);
  for (const m of plain.matchAll(CLOCK_TIME)) facts.add(`time:${m[1].replace(".", ":")}${m[2].toLowerCase()}m`);
  for (const word of wordsIn(plain)) {
    if (!/^\p{L}+$/u.test(word.text)) continue;
    const date = dateWord(word);
    if (date) facts.add(`date:${date}`);
    const n = numberWord(word.text);
    if (n !== null) facts.add(`number:${n}`);
  }
  for (const m of plain.matchAll(TIME_UNIT)) facts.add(m[1] ? `unit:${m[1].toLowerCase()} ${m[2].toLowerCase()}` : `unit:${m[2].toLowerCase()}`);
  for (const m of plain.matchAll(VAGUE)) facts.add(`vague:${m[1].toLowerCase().replace(/\s+/g, " ")}`);
  return facts;
}

export function newFacts(text: string, answers: readonly string[]): string[] {
  const known = new Set(answers.flatMap((a) => [...factsIn(a)]));
  return [...factsIn(text)].filter((f) => !known.has(f));
}

export function checkAiReply(text: string, input: CheckInput): CheckResult {
  if (!stoppedCleanly(input)) return { ok: false, rule: "stop" };
  if (findClaims(text).length > 0 || namesMedicalCondition(text)) return { ok: false, rule: "claims" };
  if (input.noOrdersRule && saysNoOrders(text.replace(NAMED_LINK, "$1"))) return { ok: false, rule: "no_orders" };
  const tree = fromMarkdown(text) as MdNode;
  if (breaksFormat(text, tree)) return { ok: false, rule: "format" };
  const visible = text.replace(NAMED_LINK, "$1").trim();
  if (visible.length < 1 || visible.length > (input.maxChars ?? AI_REPLY_MAX_CHARS)) return { ok: false, rule: "length" };
  const blocks = blockTexts(text);
  if (breaksPrice(blocks, input)) return { ok: false, rule: "price" };
  if (breaksLinks(tree, blocks, input)) return { ok: false, rule: "link" };
  if (input.answers && newFacts(text, input.answers).length > 0) return { ok: false, rule: "no_new_facts" };
  return { ok: true };
}
