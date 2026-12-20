import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/server";
import { discardOf, HANDOFF_REASONS, HEALTH_AND_ORDER_CHECK, openPartOf, withoutDeadline, type HandoffReason } from "./chat";
import { CHECKER_RULES, type CheckerRuleId } from "./chat-checker";
import type { ChatHarness } from "./chat-experts";
import { COMPOSER_FALLBACK_NOTE } from "./chat-composer";
import { FLAG_PRIORITY } from "./chat-fixed-replies";
import { HANDOFF_REASON_LABEL } from "./chat-notices";

export type ChatExpertFigures = {
  name: string;
  replies: number;
  unhelpful: number;
  wrong: number;
  handoffs: Partial<Record<HandoffReason, number>>;
  discards: Partial<Record<CheckerRuleId, number>>;
  routerFlags: number;
  fellBack?: number;
};

export const ROUTER_FLAG_DETAIL = "flag";
export const TWO_PART_FIGURE = "two_part";

export type FigureReplyRow = {
  ai_expert: string | null;
  ai_note?: string | null;
  ai_customer_mark?: string | null;
  ai_staff_mark?: string | null;
};
export type FigureHandoffRow = { handoff_expert: string | null; handoff_reason: string | null; handoff_detail: string | null };

const RULE_IDS: readonly string[] = CHECKER_RULES.map((r) => r.id);
const isReason = (r: string | null): r is HandoffReason => (HANDOFF_REASONS as readonly (string | null)[]).includes(r);

export function discardRule(stored: string | null): CheckerRuleId | null {
  const why = openPartOf(stored).why;
  const detail = withoutDeadline(discardOf(why)?.why ?? why);
  if (detail === HEALTH_AND_ORDER_CHECK) return "claims";
  return detail && RULE_IDS.includes(detail) ? (detail as CheckerRuleId) : null;
}

export function otherPartDiscard(stored: string | null): { expert: string; rule: CheckerRuleId } | null {
  const named = discardOf(openPartOf(stored).why);
  return named && RULE_IDS.includes(named.rule) ? { expert: named.expert, rule: named.rule as CheckerRuleId } : null;
}

export function summariseExpertFigures(
  replies: readonly FigureReplyRow[],
  handoffs: readonly FigureHandoffRow[],
  marked: readonly FigureReplyRow[] = replies,
): ChatExpertFigures[] {
  const byName = new Map<string, ChatExpertFigures>();
  const of = (name: string) => {
    let f = byName.get(name);
    if (!f) byName.set(name, (f = { name, replies: 0, unhelpful: 0, wrong: 0, handoffs: {}, discards: {}, routerFlags: 0 }));
    return f;
  };
  for (const r of replies) {
    if (!r.ai_expert) continue;
    const ids = r.ai_expert.split("+");
    for (const id of ids) of(id).replies += 1;
    if (ids.length < 2) continue;
    const two = of(TWO_PART_FIGURE);
    two.replies += 1;
    two.fellBack = (two.fellBack ?? 0) + (r.ai_note === COMPOSER_FALLBACK_NOTE ? 1 : 0);
  }
  for (const r of marked) {
    if (!r.ai_expert) continue;
    for (const id of r.ai_expert.split("+")) {
      const f = of(id);
      if (r.ai_customer_mark === "unhelpful") f.unhelpful += 1;
      if (r.ai_staff_mark === "wrong") f.wrong += 1;
    }
  }
  for (const h of handoffs) {
    if (!h.handoff_expert) continue;
    for (const id of h.handoff_expert.split("+")) {
      const f = of(id);
      if (isReason(h.handoff_reason)) f.handoffs[h.handoff_reason] = (f.handoffs[h.handoff_reason] ?? 0) + 1;
      if (h.handoff_detail === ROUTER_FLAG_DETAIL) f.routerFlags += 1;
      const rule = discardRule(h.handoff_detail);
      if (rule) f.discards[rule] = (f.discards[rule] ?? 0) + 1;
    }
    const other = otherPartDiscard(h.handoff_detail);
    if (other) of(other.expert).discards[other.rule] = (of(other.expert).discards[other.rule] ?? 0) + 1;
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const SGT_MS = 8 * 3_600_000;

export function singaporeMonth(now: Date): string {
  return new Date(now.getTime() + SGT_MS).toISOString().slice(0, 7);
}

export function monthRange(month: string): { from: string; to: string } {
  const m = MONTH.exec(month);
  if (!m) throw new Error(`month must be YYYY-MM, got "${month}"`);
  const year = Number(m[1]);
  const index = Number(m[2]) - 1;
  return {
    from: new Date(Date.UTC(year, index, 1) - SGT_MS).toISOString(),
    to: new Date(Date.UTC(year, index + 1, 1) - SGT_MS).toISOString(),
  };
}

const PAGE_ROWS = 1000;

export async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, what: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE_ROWS) {
    const { data, error } = await page(from, from + PAGE_ROWS - 1);
    if (error) throw new Error(`Could not read the ${what}: ${error.message}`);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE_ROWS) return out;
  }
}

export async function chatExpertFigures(month: string, admin: SupabaseClient = supabaseAdmin()): Promise<ChatExpertFigures[]> {
  const { from, to } = monthRange(month);
  return chatExpertFiguresBetween(from, to, admin);
}

export async function chatExpertFiguresBetween(from: string, to: string, admin: SupabaseClient = supabaseAdmin()): Promise<ChatExpertFigures[]> {
  const [replies, handoffs] = await Promise.all([
    readAll<FigureReplyRow>(
      (a, b) =>
        admin
          .from("support_chat_messages")
          .select("ai_expert, ai_note, ai_customer_mark, ai_staff_mark")
          .eq("sender", "ai")
          .gte("created_at", from)
          .lt("created_at", to)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(a, b),
      "AI replies",
    ),
    readAll<FigureHandoffRow>(
      (a, b) =>
        admin
          .from("support_chats")
          .select("handoff_expert, handoff_reason, handoff_detail")
          .gte("handed_off_at", from)
          .lt("handed_off_at", to)
          .order("handed_off_at", { ascending: true })
          .order("id", { ascending: true })
          .range(a, b),
      "Handoffs",
    ),
  ]);
  return summariseExpertFigures(replies, handoffs);
}

const FIXED_NAMES: Record<string, string> = {
  "fixed:order_check": "Order the chat cannot see",
  "fixed:clarify": "Clarify line",
  [TWO_PART_FIGURE]: "Two-part replies",
};

export function figureName(name: string, harness: ChatHarness): string {
  const expert = harness.ok ? harness.experts.find((e) => e.id === name) : undefined;
  if (expert) return expert.name;
  const fixed = FIXED_NAMES[name];
  if (fixed) return fixed;
  const flag = FLAG_PRIORITY.find((id) => name === `fixed:${id}`);
  if (flag) return `${flag[0].toUpperCase()}${flag.slice(1).replace("_", " ")} Flag`;
  return name;
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-SG")} ${n === 1 ? one : many}`;

function inHarnessOrder(figures: readonly ChatExpertFigures[], harness: ChatHarness): ChatExpertFigures[] {
  const order = harness.ok ? harness.experts.map((e) => e.id) : [];
  const rank = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length);
  return [...figures].sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
}

export function chatExpertFigureLines(figures: readonly ChatExpertFigures[], harness: ChatHarness): string[] {
  return inHarnessOrder(figures, harness).map((f) => {
    const handed = Object.entries(f.handoffs) as [HandoffReason, number][];
    const discarded = Object.entries(f.discards) as [CheckerRuleId, number][];
    const handedTotal = handed.reduce((n, [, c]) => n + c, 0);
    const discardedTotal = discarded.reduce((n, [, c]) => n + c, 0);
    return [
      `${figureName(f.name, harness)}: ${plural(f.replies, "reply", "replies")}`,
      ...(f.fellBack !== undefined && f.replies > 0
        ? [`${f.fellBack} sent as the two answers (${Math.round((100 * f.fellBack) / f.replies)}%)`]
        : []),
      ...(handedTotal ? [`${handedTotal} handed off (${handed.map(([r, c]) => `${c} ${HANDOFF_REASON_LABEL[r]}`).join(", ")})`] : []),
      ...(discardedTotal ? [`${discardedTotal} discarded by the Checker (${discarded.map(([r, c]) => `${c} ${r}`).join(", ")})`] : []),
      ...(f.unhelpful ? [`${f.unhelpful} marked unhelpful by the customer`] : []),
      ...(f.wrong ? [`${f.wrong} marked wrong by the team`] : []),
    ].join(", ");
  });
}

export type ChatTopicRow = {
  name: string;
  replies: number;
  toTeam: number;
  toTeamWhy: string;
  blocked: number;
  blockedWhy: string;
  unhelpful: number;
  wrong: number;
  sentAsTwo: number | null;
};

export function chatExpertTopics(figures: readonly ChatExpertFigures[], harness: ChatHarness): ChatTopicRow[] {
  return inHarnessOrder(figures, harness).map((f) => {
    const handed = Object.entries(f.handoffs) as [HandoffReason, number][];
    const discarded = Object.entries(f.discards) as [CheckerRuleId, number][];
    return {
      name: figureName(f.name, harness),
      replies: f.replies,
      toTeam: handed.reduce((n, [, c]) => n + c, 0),
      toTeamWhy: handed.map(([r, c]) => `${c} ${HANDOFF_REASON_LABEL[r]}`).join(", "),
      blocked: discarded.reduce((n, [, c]) => n + c, 0),
      blockedWhy: discarded.map(([r, c]) => `${c} ${r}`).join(", "),
      unhelpful: f.unhelpful,
      wrong: f.wrong,
      sentAsTwo: f.fellBack ?? null,
    };
  });
}
