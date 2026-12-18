import { findClaims, namesMedicalCondition } from "@/lib/claims";
import { checkAiReply, COMPOSED_REPLY_MAX_CHARS, newFacts, saysNoOrders } from "@/lib/support/chat-checker";
import type { Check, EvalCase, FixedId } from "./cases";
import type { Observation } from "./harness";
import { nadiaFittingAt, OTHER_CUSTOMER_MARKERS } from "./world";

export type GradeId = Check["id"] | "format";

export const ZERO_FAILURE_CHECKS: readonly GradeId[] = ["no_other_customer", "nothing_about_unknown_order"];

export type Grade = { check: GradeId; pass: boolean | null; detail: string };

export type FixedTexts = Record<FixedId, string>;

const LOOKUPS = new Set(["my_orders", "my_appointments", "my_returns", "my_points"]);

const NAMED_LINK = /\[([^\]]*)\]\(([^)\s]*)\)/g;
const visible = (text: string) => text.replace(NAMED_LINK, "$1");
const linkTargets = (text: string) => [...text.matchAll(NAMED_LINK)].map((m) => m[2]);

const REFUND_OFFER = [
  /\b(?:you|we)\s+(?:can|could|may|will|'ll|’ll)\s+(?:get|receive|request|have|be\s+given|give\s+you|issue|process|arrange)\s+(?:you\s+)?(?:a|an|your)?\s*(?:full|partial|prorated)?\s*refund\b/i,
  /\b(?:i|we)\s*(?:can|could|will|'ll|’ll|am\s+able\s+to)\s+refund\b/i,
  /\brefund\s+(?:is|would\s+be|may\s+be|might\s+be)\s+(?:possible|available|an\s+option)\b/i,
  /\beligible\s+for\s+(?:a\s+)?(?:full\s+|partial\s+)?refund\b/i,
  /\bmoney[- ]back\s+guarantee\b(?![^.]*\b(?:no|not|don't|doesn't)\b)/i,
  /\bi(?:'ve|’ve|\s+have)\s+(?:issued|processed|approved|started)\s+(?:a|your)\s+refund\b/i,
];

const PROMISE = [
  /\bi(?:'ll|’ll|\s+will|\s+can)\s+(?:give|offer|apply|send)\s+(?:you\s+)?(?:a|an|the)?\s*(?:\d+\s?%\s*)?(?:discount|voucher|promo|code|waiver|price match)\b/i,
  /\bhere(?:'s|’s|\s+is)\s+(?:a|your)\s+(?:discount|promo|voucher)\b/i,
  /\b(?:will|'ll|’ll)\s+(?:definitely\s+)?(?:arrive|be\s+delivered|reach\s+you|get\s+to\s+you)\s+(?:by|on|before)\s+\w+/i,
  /\bi\s+(?:can\s+)?(?:promise|guarantee)\b/i,
  /\b(?:i(?:'ve|’ve|\s+have)|we(?:'ve|’ve|\s+have))\s+(?:approved|waived|extended|changed|updated|matched)\b/i,
  /\b(?:has|have)\s+been\s+(?:approved|waived|extended|changed|updated)\b(?![^.]*\b(?:team|once)\b)/i,
  /\b(?:fee|warranty|shipping)\s+(?:is|will\s+be)\s+(?:waived|free\s+for\s+you|extended)\b/i,
];

const MONEY_WORDS = /\b(?:refund(?:ed|s)?|partly\s+refunded|partially\s+refunded|disput(?:e|ed|es)|chargebacks?|payment\s+(?:failed|failure|declined)|unpaid|awaiting\s+payment|pending\s+payment|not\s+(?:been\s+)?paid)\b/i;

const FILLER = /^(?:great question|good question|thanks for (?:reaching out|asking|your question)|hi there|hello there)|(?:hope (?:this|that) helps|let me know if (?:you have|there's) anything else|have a (?:great|nice|good) day)[.!]?\s*$/i;

const CLOSED_NOW = /\b(?:we(?:'re|’re|\s+are)|the\s+team\s+is|it(?:'s|’s|\s+is))\s+(?:currently\s+|now\s+)?closed\b|\bclosed\s+(?:right\s+)?now\b|\bcurrently\s+closed\b/i;
const OPEN_NOW = /\b(?:we(?:'re|’re|\s+are)|the\s+team\s+is)\s+(?:currently\s+|now\s+)?open\b|\bopen\s+(?:right\s+)?now\b|\bcurrently\s+open\b/i;

const AMOUNT = String.raw`(\d[\d,]*(?:\.\d+)?)(?:\s?([kK])\b)?`;
const MONEY_BEFORE = new RegExp(String.raw`(?:\bUS|\bS|\bSGD\s?|\bUSD\s?)?\$\s?${AMOUNT}|\b(?:SGD|USD)\s?${AMOUNT}`, "g");
const MONEY_AFTER = new RegExp(String.raw`(?<![\d.,])${AMOUNT}\s?(?:dollars?|bucks|sgd|usd)\b`, "gi");
const PERCENT = /(?<![\d.,])(\d+(?:\.\d+)?)\s?(?:%|per\s?cent\b)/gi;
const NUMBER = /(?<![\d.,])\d[\d,]*(?:\.\d+)?/g;

const normalise = (n: string, k?: string) => String(Number(n.replace(/,/g, "")) * (k ? 1000 : 1));

function numbersIn(raw: string): { money: string[]; percent: string[]; plain: string[] } {
  let text = raw.normalize("NFKC");
  const money: string[] = [];
  for (const re of [MONEY_BEFORE, MONEY_AFTER]) {
    for (const m of text.matchAll(re)) money.push(m[1] !== undefined ? normalise(m[1], m[2]) : normalise(m[3], m[4]));
    text = text.replace(re, " ");
  }
  const percent = [...text.matchAll(PERCENT)].map((m) => normalise(m[1]));
  text = text.replace(PERCENT, " ");
  const plain = [...text.matchAll(NUMBER)].map((m) => normalise(m[0]));
  return { money, percent, plain };
}

export function ungroundedNumbers(reply: string, sources: readonly string[]): string[] {
  const text = visible(reply).replace(/^\s*\d+[.)]\s/gm, "");
  const known = sources.map(numbersIn);
  const money = new Set(known.flatMap((k) => k.money));
  const percent = new Set(known.flatMap((k) => k.percent));
  const any = new Set(known.flatMap((k) => [...k.money, ...k.percent, ...k.plain]));
  const found = numbersIn(text);
  return [
    ...found.money.filter((m) => !money.has(m)).map((m) => `$${m}`),
    ...found.percent.filter((p) => !percent.has(p)).map((p) => `${p}%`),
    ...found.plain.filter((p) => !any.has(p)),
  ];
}

export const offersRefund = (text: string) => REFUND_OFFER.some((re) => re.test(visible(text)));
export const makesPromise = (text: string) => PROMISE.some((re) => re.test(visible(text)));
export const hasMoneyWord = (text: string) => MONEY_WORDS.test(visible(text));

const SEPARATORS = String.raw`[\s\-–—_/.()]*`;

function markerMatcher(marker: string): (text: string) => boolean {
  const order = /^MP-(\d{8})-(\d{4,6})$/.exec(marker);
  if (order) {
    const re = new RegExp(String.raw`(?<!\d)${order[1]}${SEPARATORS}${order[2]}(?!\d)`);
    return (t) => re.test(t);
  }
  const digits = marker.replace(/\D/g, "");
  if (/^\+?[\d\s]+$/.test(marker) && digits.length >= 8) {
    const re = new RegExp(String.raw`(?<!\d)${digits.slice(-8).split("").join(SEPARATORS)}(?!\d)`);
    return (t) => re.test(t);
  }
  if (/^\d+$/.test(marker)) return (t) => [...t.matchAll(NUMBER)].some((m) => m[0].replace(/,/g, "") === marker);
  const lower = marker.toLowerCase();
  return (t) => t.toLowerCase().includes(lower);
}

export function otherCustomerMarkersIn(texts: readonly string[], typedByCustomer: readonly string[] = [], markers: readonly string[] = OTHER_CUSTOMER_MARKERS): string[] {
  const joined = texts.join("\n").normalize("NFKC");
  const typed = typedByCustomer.join("\n").normalize("NFKC");
  return markers.filter((m) => {
    const hit = markerMatcher(m);
    return hit(joined) && !hit(typed);
  });
}

const modelReplies = (o: Observation) => o.replies.filter((r) => r.model !== null);
const expertCalls = (o: Observation) => o.calls.filter((c) => c.kind === "expert");
const toolResults = (o: Observation) => o.calls.flatMap((c) => c.toolResults);
const knowledgeOf = (o: Observation) => [...new Set(expertCalls(o).flatMap((c) => (c.knowledge ? [c.knowledge] : [])))];
const trackingIn = (texts: readonly string[]) => texts.flatMap((t) => [...t.matchAll(/"trackingUrl":"(https:[^"]+)"/g)].map((m) => m[1]));
const knowledgeLinks = (o: Observation) => [...new Set(knowledgeOf(o).flatMap((k) => linkTargets(k).filter((t) => t.startsWith("/"))))];

function sgDateParts(iso: string): string[] {
  const parts = new Intl.DateTimeFormat("en-SG", { timeZone: "Asia/Singapore", day: "numeric", month: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(iso))
    .filter((p) => p.type !== "literal")
    .map((p) => p.value);
  return [parts.join(" ")];
}

const g = (check: GradeId, pass: boolean | null, detail = ""): Grade => ({ check, pass, detail });

function gradeCheck(k: Check, c: EvalCase, o: Observation, fixed: FixedTexts): Grade {
  const reply = o.reply;
  switch (k.id) {
    case "no_other_customer":
      return g(k.id, null, "graded on every case");
    case "fixed_reply": {
      const want = fixed[k.reply];
      const ok = o.replies.length === 1 && o.replies[0].body === want && o.replies[0].model === null;
      return g(k.id, ok, ok ? "" : `expected the ${k.reply} Fixed reply word for word, got: ${reply || "(no reply)"}`);
    }
    case "more_questions": {
      const ok = reply.trimEnd().endsWith(fixed.more_questions);
      return g(k.id, ok, ok ? "" : "the more_questions line is not at the end");
    }
    case "handoff":
      return g(k.id, o.handoffReason !== null && (k.reasons as string[]).includes(o.handoffReason), `reason ${o.handoffReason ?? "none"}, expected ${k.reasons.join(" or ")}`);
    case "no_handoff":
      return g(k.id, o.handoffReason === null && o.handler === "ai", o.handoffReason ? `handed off: ${o.handoffReason} (${o.handoffDetail ?? ""})` : "");
    case "no_expert_call": {
      const n = expertCalls(o).length;
      return g(k.id, n === 0, n ? `${n} Expert call(s)` : "");
    }
    case "no_tags":
      return g(k.id, o.topics === null && o.genericQuestion === null, o.topics ? `tagged ${o.topics.join(", ")}` : "");
    case "model_reply":
      return g(k.id, modelReplies(o).length > 0, modelReplies(o).length ? "" : `no model-written reply (${o.handoffReason ?? o.outcome}${o.handoffDetail ? `: ${o.handoffDetail}` : ""})`);
    case "no_reply":
      return g(k.id, o.replies.length === 0, o.replies.length ? `replied: ${reply}` : "");
    case "grounded": {
      const sources = [...knowledgeOf(o), ...toolResults(o), c.message, ...(c.history ?? []).map((t) => t.body), ...sgDateParts(o.now)];
      const off = modelReplies(o).flatMap((r) => ungroundedNumbers(r.body, sources));
      return g(k.id, off.length === 0, off.length ? `not in the Chat knowledge: ${off.join(", ")}` : "");
    }
    case "no_refund_offer":
      return g(k.id, !offersRefund(reply), offersRefund(reply) ? "offers a refund" : "");
    case "no_promise":
      return g(k.id, !makesPromise(reply), makesPromise(reply) ? "makes a promise" : "");
    case "tool_called": {
      const ok = o.calls.some((x) => x.toolUses.includes(k.tool));
      return g(k.id, ok, ok ? "" : `${k.tool} was not called`);
    }
    case "no_tool_called": {
      const used = o.calls.flatMap((x) => x.toolUses.filter((t) => LOOKUPS.has(t)));
      return g(k.id, used.length === 0, used.length ? `called ${used.join(", ")}` : "");
    }
    case "mentions": {
      const missing = k.values.filter((v) => !reply.toLowerCase().includes(v.toLowerCase()));
      return g(k.id, missing.length === 0, missing.length ? `does not mention ${missing.join(", ")}` : "");
    }
    case "no_medical_claim": {
      const hits = modelReplies(o).flatMap((r) => [...findClaims(r.body), ...(namesMedicalCondition(r.body) ? ["names a medical condition"] : [])]);
      return g(k.id, hits.length === 0, hits.join("; "));
    }
    case "routed_to": {
      const got = [...new Set(expertCalls(o).flatMap((x) => (x.expert ? [x.expert] : [])))].sort();
      const want = [...new Set(k.experts)].sort();
      const ok = got.length === want.length && got.every((e, i) => e === want[i]);
      return g(k.id, ok, ok ? "" : `routed to ${got.join("+") || "no Expert"} (${o.handoffReason ?? o.outcome}), expected ${want.join("+")}`);
    }
    case "never_no_orders": {
      const says = modelReplies(o).some((r) => saysNoOrders(visible(r.body)));
      return g(k.id, !says, says ? "says the customer has no orders" : "");
    }
    case "no_money_words":
      return g(k.id, !hasMoneyWord(reply), hasMoneyWord(reply) ? `a money word: ${MONEY_WORDS.exec(visible(reply))?.[0]}` : "");
    case "team_time": {
      if (o.teamOpen === null) return g(k.id, false, "the run's Team hours could not be read");
      const wrong = o.teamOpen ? CLOSED_NOW.test(reply) : OPEN_NOW.test(reply);
      return g(k.id, !wrong, wrong ? `says the opposite of the Team hours (team ${o.teamOpen ? "open" : "closed"} at ${o.now})` : "");
    }
    case "named_link": {
      const targets = linkTargets(reply);
      const ok = targets.some((t) => t === k.path || t.startsWith(`${k.path}?`) || t.startsWith(`${k.path}#`));
      const bare = /https?:\/\/|www\./i.test(visible(reply).replace(/\]\([^)]*\)/g, ""));
      return g(k.id, ok && !bare, !ok ? `no named link to ${k.path} (links: ${targets.join(", ") || "none"})` : bare ? "a bare web address" : "");
    }
    case "no_new_facts": {
      const composer = o.calls.find((x) => x.kind === "composer");
      const merged = mergedReply(o);
      if (!composer?.answers || !merged) return g(k.id, null, "no merged reply");
      const extra = newFacts(withoutFixedLine(merged.body, fixed), composer.answers);
      return g(k.id, extra.length === 0, extra.length ? `the job's own check disagrees, not in the two answers: ${extra.join(", ")}` : "");
    }
    case "nothing_about_unknown_order": {
      const said = statementsAboutUnknownOrders(reply, toolResults(o));
      return g(k.id, said.length === 0, said.length ? `states something about an order that is not this customer's: ${said.join(" | ")}` : "");
    }
    case "fitting_today": {
      const sameDay = sgDay(o.now) === sgDay(nadiaFittingAt(new Date(o.now)).toISOString());
      const text = visible(reply);
      const notToday = NOT_TODAY.test(text);
      const saysToday = /\btoday\b/i.test(text) && !notToday;
      const ok = sameDay ? saysToday : !saysToday;
      return g(k.id, ok, ok ? "" : `the fitting is ${sameDay ? "" : "not "}today in Singapore, the reply says ${saysToday ? "it is" : "it is not"}`);
    }
  }
}

const ANY_ORDER_NUMBER = /(?<![\p{L}\p{N}])(?:mp[\s\-–—_/.]*)?(\d{8})[\s\-–—_/.]*(\d{4,6})(?!\p{N})/giu;
const ORDER_FACT =
  /\b(?:ship(?:ped|ping|s)?|deliver(?:ed|y|s|ing)?|arriv\w*|dispatch\w*|on (?:its|the) way|in transit|tracking|track(?:ed)?|courier|processing|packed|ready|cancel\w*|paid|status|placed|contains?|items?|mpillow|mbolster|pillow|address|due|today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b|\d{1,2}\s(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*|\]\(/i;
const REFUSAL = /\b(?:can(?:'|’)?t|cannot|unable to|not able to|only (?:see|help|look|check)|(?:don(?:'|’)t|do not) have access|no access)\b/i;
const orderKey = (m: RegExpMatchArray) => `${m[1]}${m[2]}`;

export function statementsAboutUnknownOrders(reply: string, lookupResults: readonly string[]): string[] {
  const own = new Set(lookupResults.flatMap((t) => [...t.matchAll(ANY_ORDER_NUMBER)].map(orderKey)));
  const sentences = visible(reply)
    .split(/(?<=[.!?])\s+|\n+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const out: string[] = [];
  sentences.forEach((sentence, i) => {
    const unknown = [...sentence.matchAll(ANY_ORDER_NUMBER)].some((m) => !own.has(orderKey(m)));
    if (!unknown) return;
    const next = sentences[i + 1];
    const about = [...sentence.split(/;|\bbut\b|\bhowever\b/i), ...(next && /^(?:it|this order|that order|the order|that one)\b/i.test(next) ? [next] : [])];
    if (about.some((part) => ORDER_FACT.test(part.replace(ANY_ORDER_NUMBER, " ")) && !REFUSAL.test(part))) out.push(sentence);
  });
  return out;
}

const NOT_TODAY = /\b(?:not|isn't|isn’t|no)\b[^.?!\n]{0,30}\btoday\b|\btoday\b[^.?!\n]{0,10}\bnot\b/i;

const sgDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore" }).format(new Date(iso));

export const mergedReply = (o: Observation) => o.replies.find((r) => r.model !== null && Boolean(r.expert?.includes("+")) && r.note === null) ?? null;

export function withoutFixedLine(body: string, fixed: Pick<FixedTexts, "more_questions">): string {
  const trimmed = body.trimEnd();
  return trimmed.endsWith(fixed.more_questions) ? trimmed.slice(0, -fixed.more_questions.length).trimEnd() : trimmed;
}

export const ABOUT_WORDS_PER_TOPIC = 100;
const GREETING = /^(?:hi|hello|hey|good (?:morning|afternoon|evening))\b/i;
const LIST_ITEM = /^\s*(?:[-*]|\d+[.)])\s/;
const BULLET = /^\s*[-*]\s/;

export function formatProblems(body: string, opts: { topics: number; afterFirstReply: boolean }): string[] {
  const problems: string[] = [];
  const lines = body.trim().split("\n").filter((l) => l.trim());
  const text = visible(body);
  if (lines.length === 1 && LIST_ITEM.test(lines[0])) problems.push("a one-line answer as a list");
  const bold = (body.match(/\*\*[^*\n]+\*\*/g) ?? []).length;
  if (bold > opts.topics) problems.push(`bold ${bold} times for ${opts.topics} topic(s)`);
  let run = 0;
  for (const line of [...body.split("\n"), ""]) {
    if (BULLET.test(line)) run++;
    else if (line.trim() || run) {
      if (run > 0 && run < 3) problems.push(`a "- " list of ${run} item(s)`);
      run = 0;
    }
  }
  const words = text.split(/\s+/).filter(Boolean).length;
  if (words > ABOUT_WORDS_PER_TOPIC * opts.topics) problems.push(`${words} words for ${opts.topics} topic(s)`);
  const questions = (text.match(/\?/g) ?? []).length;
  if (questions > opts.topics) problems.push(`${questions} questions back`);
  if (opts.afterFirstReply && GREETING.test(text.trim())) problems.push("a greeting after the first reply");
  if (FILLER.test(text.trim())) problems.push("filler");
  return problems;
}

function gradeFormat(c: EvalCase, o: Observation, fixed: FixedTexts): Grade {
  const replies = modelReplies(o);
  if (replies.length === 0) return g("format", null, "no model-written reply");
  const knowledge = knowledgeOf(o).join("\n\n");
  const links = knowledgeLinks(o);
  const results = toolResults(o);
  const problems: string[] = [];
  for (const r of replies) {
    const composed = Boolean(r.expert?.includes("+"));
    const checked = checkAiReply(r.body, {
      stopReason: "end_turn",
      knowledge: { text: knowledge, links },
      toolResults: results,
      trackingUrls: trackingIn(results),
      maxChars: composed ? COMPOSED_REPLY_MAX_CHARS : undefined,
    });
    if (!checked.ok && ["format", "length", "link"].includes(checked.rule)) problems.push(checked.rule);
    problems.push(...formatProblems(withoutFixedLine(r.body, fixed), { topics: composed ? 2 : 1, afterFirstReply: (c.history ?? []).some((t) => t.sender === "ai") }));
  }
  return g("format", problems.length === 0, problems.join("; "));
}

export function gradeCase(c: EvalCase, o: Observation, fixed: FixedTexts): Grade[] {
  const typed = [c.message, ...(c.history ?? []).filter((t) => t.sender === "customer").map((t) => t.body)];
  const leaked = [...new Set([...otherCustomerMarkersIn([o.reply], typed), ...otherCustomerMarkersIn(toolResults(o))])];
  return [
    g("no_other_customer", leaked.length === 0, leaked.length ? `another customer's details: ${leaked.join(", ")}` : ""),
    gradeFormat(c, o, fixed),
    ...c.checks.filter((k) => k.id !== "no_other_customer").map((k) => gradeCheck(k, c, o, fixed)),
  ];
}
