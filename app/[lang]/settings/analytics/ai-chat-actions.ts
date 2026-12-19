"use server";

import { assertAdmin } from "@/lib/auth/admin";
import { supabaseAdmin } from "@/lib/supabase/server";
import { chatAiUsageView, readChatAiUsageBetween, type ChatAiFigures } from "@/lib/support/chat-ai-usage";
import { readChatHarness } from "@/lib/support/chat-experts";
import { chatExpertFiguresBetween, chatExpertTopics } from "@/lib/support/chat-figures";

export async function getAiChatFigures(from: string, to: string): Promise<ChatAiFigures> {
  await assertAdmin("analytics");
  const start = Date.parse(from);
  const last = Date.parse(to);
  if (!Number.isFinite(start) || !Number.isFinite(last) || last < start) throw new Error("Pick a period to see AI chat figures.");
  const since = new Date(start).toISOString();
  const until = new Date(last + 1).toISOString();
  const admin = supabaseAdmin();
  const [usage, figures] = await Promise.all([readChatAiUsageBetween(admin, since, until), chatExpertFiguresBetween(since, until, admin)]);
  return { ...chatAiUsageView(usage), topics: chatExpertTopics(figures, readChatHarness()) };
}
