import type { SupabaseClient } from "@supabase/supabase-js";
import { aiModel, tokenCostUsd } from "@/lib/ai/models";
import { aiUsageMonthStart, formatUsageCost } from "@/lib/ai/usage";
import { HANDOFF_REASONS, type HandoffReason } from "./chat";
import { readChatHarness } from "./chat-experts";
import { HANDOFF_REASON_LABEL } from "./chat-notices";

export type ChatAiReplyRow = { ai_model: string | null; ai_input_tokens: number | null; ai_output_tokens: number | null };

export type ChatRouterTokens = { model: string; input: number; output: number };

const NO_ROUTER_TOKENS: ChatRouterTokens = { model: "", input: 0, output: 0 };

export type ChatAiUsage = {
  replies: number;
  fixedReplies: number;
  costUsd: number;
  unlistedModelCalls: number;
  handoffs: { reason: HandoffReason; count: number }[];
};

export function summariseChatAiUsage(
  replies: readonly ChatAiReplyRow[],
  handoffReasons: readonly (string | null)[],
  router: ChatRouterTokens = NO_ROUTER_TOKENS,
): ChatAiUsage {
  let costUsd = 0;
  let unlistedModelCalls = 0;
  if (router.input > 0 || router.output > 0) {
    const model = aiModel(router.model);
    if (model) costUsd += tokenCostUsd(model, router.input, router.output);
    else unlistedModelCalls += 1;
  }
  let fixedReplies = 0;
  for (const r of replies) {
    if (!r.ai_model) {
      fixedReplies += 1;
      continue;
    }
    const model = aiModel(r.ai_model);
    if (!model) {
      unlistedModelCalls += 1;
      continue;
    }
    costUsd += tokenCostUsd(model, r.ai_input_tokens ?? 0, r.ai_output_tokens ?? 0);
  }
  const handoffs = HANDOFF_REASONS.map((reason) => ({ reason, count: handoffReasons.filter((r) => r === reason).length })).filter(
    (h) => h.count > 0,
  );
  return { replies: replies.length, fixedReplies, costUsd, unlistedModelCalls, handoffs };
}

export function chatAiUsageLines(u: ChatAiUsage): string[] {
  if (u.replies === 0 && u.handoffs.length === 0) return ["No AI replies yet this month."];
  const cost = formatUsageCost(u.costUsd);
  const replies = `${u.replies.toLocaleString("en-SG")} AI ${u.replies === 1 ? "reply" : "replies"}${
    u.fixedReplies ? ` (${u.fixedReplies.toLocaleString("en-SG")} fixed)` : ""
  }, ${cost.startsWith("under") ? cost : `about ${cost}`}`;
  const total = u.handoffs.reduce((n, h) => n + h.count, 0);
  const handoffs = total
    ? `${total.toLocaleString("en-SG")} handed to the team: ${u.handoffs.map((h) => `${h.count} ${HANDOFF_REASON_LABEL[h.reason]}`).join(", ")}`
    : "None handed to the team.";
  return [replies, handoffs, ...(u.unlistedModelCalls ? [`${u.unlistedModelCalls} replies from a model not in the price list are not costed.`] : [])];
}

const PAGE_ROWS = 1000;

// ponytail: Router tokens are summed per chat and counted in the month the chat started; a per-call row is the upgrade if chats often span months.
function routerModel(): string {
  const harness = readChatHarness();
  return harness.ok ? harness.router.model : "";
}

export async function readChatAiUsageThisMonth(admin: SupabaseClient, now: Date = new Date()): Promise<ChatAiUsage> {
  const since = aiUsageMonthStart(now);
  const replies: ChatAiReplyRow[] = [];
  for (let from = 0; ; from += PAGE_ROWS) {
    const { data, error } = await admin
      .from("support_chat_messages")
      .select("ai_model, ai_input_tokens, ai_output_tokens")
      .eq("sender", "ai")
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_ROWS - 1);
    if (error) throw new Error(`Could not read this month's AI chat replies: ${error.message}`);
    const rows = (data ?? []) as ChatAiReplyRow[];
    replies.push(...rows);
    if (rows.length < PAGE_ROWS) break;
  }
  const reasons: (string | null)[] = [];
  for (let from = 0; ; from += PAGE_ROWS) {
    const { data, error } = await admin
      .from("support_chats")
      .select("handoff_reason")
      .gte("handed_off_at", since)
      .order("handed_off_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_ROWS - 1);
    if (error) throw new Error(`Could not read this month's Handoffs: ${error.message}`);
    const rows = (data ?? []) as { handoff_reason: string | null }[];
    reasons.push(...rows.map((r) => r.handoff_reason));
    if (rows.length < PAGE_ROWS) break;
  }
  const router = { model: routerModel(), input: 0, output: 0 };
  for (let from = 0; ; from += PAGE_ROWS) {
    const { data, error } = await admin
      .from("support_chats")
      .select("ai_router_input_tokens, ai_router_output_tokens")
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_ROWS - 1);
    if (error) throw new Error(`Could not read this month's Router tokens: ${error.message}`);
    const rows = (data ?? []) as { ai_router_input_tokens: number | null; ai_router_output_tokens: number | null }[];
    for (const r of rows) {
      router.input += r.ai_router_input_tokens ?? 0;
      router.output += r.ai_router_output_tokens ?? 0;
    }
    if (rows.length < PAGE_ROWS) break;
  }
  return summariseChatAiUsage(replies, reasons, router);
}
