import { findClaims, namesMedicalCondition } from "@/lib/claims";

export const CHECKER_RULES = [
  { id: "stop", description: "The model finished its answer: it did not refuse, run out of room or stop for another reason." },
  { id: "claims", description: "No medical claim and no medical condition named. A hit sends the health Fixed reply and hands the chat to the team." },
  { id: "format", description: "No headings, tables, code, images or HTML: only paragraphs, lists, bold and links." },
  { id: "length", description: "Between 1 and 900 characters, not counting link targets." },
  { id: "price", description: "Every $ amount is one the Chat knowledge or a lookup of this turn gives." },
  {
    id: "link",
    description:
      "Every link is named, [words](target), and goes to a page the Chat knowledge links to or a tracking link from a lookup of this turn. No bare web address.",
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

const NAMED_LINK = /\[([^\]]*)\]\(([^)\s]*)\)/g;
const BARE_URL = /\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/\S*/i;
const SITE_HOSTS = new Set(["mpillow.com", "www.mpillow.com"]);
const MONEY = /\$\s?(\d[\d,]*(?:\.\d+)?)/g;

const amounts = (text: string) => [...text.matchAll(MONEY)].map((m) => Number(m[1].replace(/,/g, "")));

const withoutLinkTargets = (text: string) => text.replace(NAMED_LINK, "$1");

function breaksFormat(text: string): boolean {
  return text.split("\n").some((line) => {
    const l = line.trim();
    return l.startsWith("#") || /^\|.*\|$/.test(l) || l.startsWith("```") || l.startsWith("~~~");
  })
    || /!\[[^\]]*\]\(/.test(text)
    || /<\/?[a-z!][^>]*>/i.test(text)
    || /```/.test(text);
}

function sitePath(target: string): string | null {
  if (target.startsWith("/") && !target.startsWith("//") && !target.includes("\\")) return target;
  try {
    const url = new URL(target);
    return url.protocol === "https:" && SITE_HOSTS.has(url.hostname) ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}

function linkAllowed(words: string, target: string, input: CheckInput): boolean {
  if (!words.trim() || BARE_URL.test(words) || words.includes("[")) return false;
  const path = sitePath(target);
  if (path !== null) {
    const bare = path.split(/[?#]/)[0];
    return input.knowledge.links.includes(path) || input.knowledge.links.includes(bare);
  }
  return /^https:\/\//.test(target) && input.toolResults.some((r) => r.includes(target));
}

function breaksLinks(text: string, input: CheckInput): boolean {
  for (const m of text.matchAll(NAMED_LINK)) if (!linkAllowed(m[1], m[2], input)) return true;
  const rest = text.replace(NAMED_LINK, " ");
  return BARE_URL.test(rest) || /\]\(/.test(rest);
}

export function checkAiReply(text: string, input: CheckInput): CheckResult {
  if (input.stopReason !== "end_turn") return { ok: false, rule: "stop" };
  if (findClaims(text).length > 0 || namesMedicalCondition(text)) return { ok: false, rule: "claims" };
  if (breaksFormat(text)) return { ok: false, rule: "format" };
  const visible = withoutLinkTargets(text).trim();
  if (visible.length < 1 || visible.length > AI_REPLY_MAX_CHARS) return { ok: false, rule: "length" };
  const known = new Set([input.knowledge.text, ...input.toolResults].flatMap(amounts));
  if (amounts(text).some((a) => !known.has(a))) return { ok: false, rule: "price" };
  if (breaksLinks(text, input)) return { ok: false, rule: "link" };
  return { ok: true };
}
