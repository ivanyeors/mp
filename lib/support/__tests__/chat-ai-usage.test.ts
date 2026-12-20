import { describe, expect, it } from "vitest";
import { fakeSupabaseAdmin } from "@/lib/supabase/__tests__/fake-admin";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chatAiUsageView, readChatAiUsageBetween, summariseChatAiUsage } from "@/lib/support/chat-ai-usage";

describe("this month's website chat AI figures", () => {
  it("counts replies, costs model replies with tokenCostUsd, and groups Handoffs by reason", () => {
    const u = summariseChatAiUsage(
      [
        { ai_model: "claude-opus-5-5", ai_input_tokens: 100_000, ai_output_tokens: 10_000 },
        { ai_model: "claude-opus-5-5", ai_input_tokens: 50_000, ai_output_tokens: 0 },
        { ai_model: null, ai_input_tokens: null, ai_output_tokens: null },
        { ai_model: "some-old-model", ai_input_tokens: 9, ai_output_tokens: 9 },
      ],
      ["failed", "failed", "health_question", null],
    );
    expect(u).toEqual({
      replies: 4,
      fixedReplies: 1,
      costUsd: (150_000 * 4 + 10_000 * 20) / 1_000_000,
      unlistedModelCalls: 1,
      handoffs: [
        { reason: "failed", count: 2 },
        { reason: "health_question", count: 1 },
      ],
    });
    expect(chatAiUsageView(u)).toEqual({
      replies: 4,
      fixedReplies: 1,
      cost: "US$0.80",
      uncosted: 1,
      handoffs: [
        { label: "The AI failed", count: 2 },
        { label: "A health question", count: 1 },
      ],
    });
    expect(chatAiUsageView(summariseChatAiUsage([], ["health_question", "failed", "failed", "customer_asked"])).handoffs).toEqual([
      { label: "The AI failed", count: 2 },
      { label: "Asked for a person", count: 1 },
      { label: "A health question", count: 1 },
    ]);
  });

  it("adds the Router's tokens under the Router's model", () => {
    const replies = [{ ai_model: "claude-opus-5-5", ai_input_tokens: 0, ai_output_tokens: 0 }];
    const u = summariseChatAiUsage(replies, [], { model: "claude-opus-5-5", input: 1_000_000, output: 100_000 });
    expect(u.costUsd).toBeCloseTo(4 + 2);
    expect(summariseChatAiUsage(replies, [], { model: "gone", input: 5, output: 5 }).unlistedModelCalls).toBe(1);
  });

  it("reads only the period's ai rows, Handoffs and Router tokens: from its start, up to but not at its end", async () => {
    const db = {
      support_chat_messages: [
        { id: 1, sender: "ai", ai_model: "claude-opus-5-5", ai_input_tokens: 1000, ai_output_tokens: 100, created_at: "2026-11-30T15:59:00Z" },
        { id: 2, sender: "ai", ai_model: "claude-opus-5-5", ai_input_tokens: 1000, ai_output_tokens: 100, created_at: "2026-11-30T16:01:00Z" },
        { id: 3, sender: "customer", ai_model: null, ai_input_tokens: null, ai_output_tokens: null, created_at: "2026-12-02T00:00:00Z" },
        { id: 4, sender: "ai", ai_model: "claude-opus-5-5", ai_input_tokens: 1000, ai_output_tokens: 100, created_at: "2026-12-31T16:00:00Z" },
      ],
      support_chats: [
        { id: "a", handoff_reason: "cap_reached", handed_off_at: "2026-12-03T00:00:00Z", created_at: "2026-12-03T00:00:00Z", ai_router_input_tokens: 1_000_000, ai_router_output_tokens: 0 },
        { id: "b", handoff_reason: "failed", handed_off_at: "2026-11-20T00:00:00Z", created_at: "2026-11-20T00:00:00Z", ai_router_input_tokens: 9_000_000, ai_router_output_tokens: 0 },
        { id: "c", handoff_reason: null, handed_off_at: null, created_at: "2026-12-10T00:00:00Z", ai_router_input_tokens: 0, ai_router_output_tokens: 0 },
        { id: "d", handoff_reason: "failed", handed_off_at: "2026-12-31T16:00:00Z", created_at: "2026-12-31T16:00:00Z", ai_router_input_tokens: 7_000_000, ai_router_output_tokens: 0 },
      ],
    };
    const u = await readChatAiUsageBetween(fakeSupabaseAdmin(db) as unknown as SupabaseClient, "2026-11-30T16:00:00.000Z", "2026-12-31T16:00:00.000Z");
    expect(u.replies).toBe(1);
    expect(u.handoffs).toEqual([{ reason: "cap_reached", count: 1 }]);
    expect(u.costUsd).toBeCloseTo((1000 * 4 + 100 * 20) / 1_000_000 + 4);
  });
});
