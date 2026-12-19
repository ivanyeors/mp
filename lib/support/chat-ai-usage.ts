import type { SupabaseClient } from "@supabase/supabase-js";
import { aiModel, tokenCostUsd } from "@/lib/ai/models";
import { formatUsageCost } from "@/lib/ai/usage";
import { HANDOFF_REASONS, type HandoffReason } from "./chat";
import { readChatHarness } from "./chat-experts";
import { HANDOFF_REASON_LABEL } from "./chat-notices";
import type { ChatTopicRow } from "./chat-figures";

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

export type ChatAiUsageView = {
  replies: number;
  fixedReplies: number;
  cost: string;
  uncosted: number;
  handoffs: { label: string; count: number }[];
};

export type ChatAiFigures = ChatAiUsageView & { topics: ChatTopicRow[] };

const capitalised = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;

export function chatAiUsageView(u: ChatAiUsage): ChatAiUsageView {
  return {
    replies: u.replies,
    fixedReplies: u.fixedReplies,
    cost: formatUsageCost(u.costUsd),
    uncosted: u.unlistedModelCalls,
    handoffs: u.handoffs
      .map((h) => ({ label: capitalised(HANDOFF_REASON_LABEL[h.reason]), count: h.count }))
      .sort((a, b) => b.count - a.count),
  };
}

const PAGE_ROWS = 1000;

// ponytail: Router tokens are summed per chat and counted when the chat started; a per-call row is the upgrade if chats often span periods.
function routerModel(): string {
  const harness = readChatHarness();
  return harness.ok ? harness.router.model : "";
}

export async function readChatAiUsageBetween(admin: SupabaseClient, since: string, until: string): Promise<ChatAiUsage> {
  const replies: ChatAiReplyRow[] = [];
  for (let from = 0; ; from += PAGE_ROWS) {
    const { data, error } = await admin
      .from("support_chat_messages")
      .select("ai_model, ai_input_tokens, ai_output_tokens")
      .eq("sender", "ai")
      .gte("created_at", since)
      .lt("created_at", until)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_ROWS - 1);
    if (error) throw new Error(`Could not read the period's AI chat replies: ${error.message}`);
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
      .lt("handed_off_at", until)
      .order("handed_off_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_ROWS - 1);
    if (error) throw new Error(`Could not read the period's Handoffs: ${error.message}`);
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
      .lt("created_at", until)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_ROWS - 1);
    if (error) throw new Error(`Could not read the period's Router tokens: ${error.message}`);
    const rows = (data ?? []) as { ai_router_input_tokens: number | null; ai_router_output_tokens: number | null }[];
    for (const r of rows) {
      router.input += r.ai_router_input_tokens ?? 0;
      router.output += r.ai_router_output_tokens ?? 0;
    }
    if (rows.length < PAGE_ROWS) break;
  }
  return summariseChatAiUsage(replies, reasons, router);
}
