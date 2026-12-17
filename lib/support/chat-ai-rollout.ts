import { createHash } from "node:crypto";
import type { ChatAiSettings } from "@/lib/ai/chat-settings";
import type { ChatHandler } from "./chat";

export const RECENT_TEAM_CHAT_DAYS = 7;

export function rolloutBucket(chatId: string): number {
  return parseInt(createHash("sha256").update(chatId).digest("hex").slice(0, 8), 16) % 100;
}

export function chatHandlerAtStart(
  s: ChatAiSettings,
  input: { chatId: string; email: string; claudeConfigured: boolean; recentTeamChat: boolean },
): ChatHandler {
  if (!s.enabled || !input.claudeConfigured || input.recentTeamChat) return "team";
  if (s.testEmails.includes(input.email.trim().toLowerCase())) return "ai";
  return rolloutBucket(input.chatId) < s.sharePercent ? "ai" : "team";
}
