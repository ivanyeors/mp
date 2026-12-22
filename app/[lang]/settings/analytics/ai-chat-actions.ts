"use server";

import { sgDayRange } from "@/lib/analytics/sg-calendar";
import { assertAdmin } from "@/lib/auth/admin";
import { supabaseAdmin } from "@/lib/supabase/server";
import { chatAiUsageView, readChatAiUsageBetween, type ChatAiFigures } from "@/lib/support/chat-ai-usage";
import { readChatHarness } from "@/lib/support/chat-experts";
import { chatExpertFiguresBetween, chatExpertTopics } from "@/lib/support/chat-figures";

export async function getAiChatFigures(from: string, to: string): Promise<ChatAiFigures> {
  await assertAdmin("analytics");
  const range = sgDayRange(from, to);
  const since = range.from.toISOString();
  const until = range.toExclusive.toISOString();
  const admin = supabaseAdmin();
  const [usage, figures] = await Promise.all([readChatAiUsageBetween(admin, since, until), chatExpertFiguresBetween(since, until, admin)]);
  return { ...chatAiUsageView(usage), topics: chatExpertTopics(figures, readChatHarness()) };
}
