import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { HandoffReason } from "./chat";
import type { CheckerRuleId } from "./chat-checker";
import { CHAT_HARNESS_DIR, type ChatExpert, type ChatHarness } from "./chat-experts";
import { chatExpertFigures, TWO_PART_FIGURE, type ChatExpertFigures } from "./chat-figures";
import { FLAG_PRIORITY, fixedReplyExpert, type FixedLineId, type FlagId } from "./chat-fixed-replies";
import type { ChatKnowledgeSectionId } from "./chat-knowledge";
import type { LookupName } from "./chat-lookups";

export const CAN_SEE_KNOWLEDGE: Record<ChatKnowledgeSectionId, string> = {
  about: "what Mpillow is and makes, as published",
  faq: "the published FAQ",
  "product-faq": "the product pages' FAQs",
  policy: "the shipping, warranty and no-refund policy",
  fees: "the fitting and re-adjustment fees",
  prices: "the \"from\" price of each product",
  locations: "the fitting locations",
  "team-hours": "the Team hours",
  "reach-us": "how to reach the team",
  "self-service": "what a customer can do themselves on the site",
};

export const CAN_SEE_LOOKUP: Record<LookupName, string> = {
  my_orders: "the customer's own orders: number, progress, items, courier, tracking",
  my_appointments: "the customer's own upcoming appointments: kind, time, location",
  my_returns: "the customer's own Returns: reference, order number, resolution, progress",
  my_points: "the customer's own points: available and pending",
};

export const NO_CUSTOMER_DATA = "no customer data";

export function canSee(expert: Pick<ChatExpert, "knowledge" | "lookups">): string[] {
  return [
    ...expert.knowledge.map((k) => CAN_SEE_KNOWLEDGE[k]),
    ...(expert.lookups.length ? expert.lookups.map((l) => CAN_SEE_LOOKUP[l]) : [NO_CUSTOMER_DATA]),
  ];
}

export type ChatAgentId = "router" | "flags" | "shared" | "composer" | "themes" | string;

const TOP_FILES: readonly string[] = ["router", "flags", "shared", "composer", "themes"];

export function chatAgentFile(id: ChatAgentId): string {
  return TOP_FILES.includes(id) ? `${id}.md` : `experts/${id}.md`;
}

export function chatAgentKnown(harness: ChatHarness, id: string): boolean {
  if (TOP_FILES.includes(id)) return true;
  return harness.ok && harness.experts.some((e) => e.id === id);
}

const AGENT_ID = /^[a-z][a-z0-9_]*$/;

export function readChatAgentSource(id: ChatAgentId, dir: string = CHAT_HARNESS_DIR): string | null {
  if (!AGENT_ID.test(id)) return null;
  try {
    return readFileSync(join(dir, chatAgentFile(id)), "utf8");
  } catch {
    return null;
  }
}

export const flagFigureName = (id: FlagId | FixedLineId) => fixedReplyExpert(id);

export function routerFlagsRaised(figures: readonly ChatExpertFigures[]): number {
  return FLAG_PRIORITY.reduce((sum, flag) => sum + figuresFor(figures, flagFigureName(flag)).routerFlags, 0);
}

export function figuresFor(figures: readonly ChatExpertFigures[], name: string): ChatExpertFigures {
  return figures.find((f) => f.name === name) ?? { name, replies: 0, unhelpful: 0, wrong: 0, handoffs: {}, discards: {}, routerFlags: 0 };
}

export function twoPartFigures(figures: readonly ChatExpertFigures[]): { replies: number; fellBack: number; sharePercent: number | null } {
  const f = figuresFor(figures, TWO_PART_FIGURE);
  const fellBack = f.fellBack ?? 0;
  return { replies: f.replies, fellBack, sharePercent: f.replies ? Math.round((100 * fellBack) / f.replies) : null };
}

export const totalOf = (counts: Partial<Record<HandoffReason | CheckerRuleId, number>>) => Object.values(counts).reduce<number>((n, c) => n + (c ?? 0), 0);

export function discardsByRule(figures: readonly ChatExpertFigures[]): Partial<Record<CheckerRuleId, number>> {
  const out: Partial<Record<CheckerRuleId, number>> = {};
  for (const f of figures) for (const [rule, c] of Object.entries(f.discards) as [CheckerRuleId, number][]) out[rule] = (out[rule] ?? 0) + c;
  return out;
}

export function previousMonths(month: string, count: number): string[] {
  const [year, m] = month.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(year, m - 1 - i, 1));
    return d.toISOString().slice(0, 7);
  });
}

export type MonthFigures = { month: string; figures: ChatExpertFigures[] | null };

export async function chatFiguresByMonth(months: readonly string[], admin: SupabaseClient = supabaseAdmin()): Promise<MonthFigures[]> {
  return Promise.all(
    months.map((month) =>
      chatExpertFigures(month, admin)
        .then((figures) => ({ month, figures }))
        .catch((err: unknown) => {
          console.error(`[chat-agents] figures for ${month} failed:`, err instanceof Error ? err.message : err);
          return { month, figures: null };
        }),
    ),
  );
}
