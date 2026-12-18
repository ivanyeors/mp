import { createHash } from "node:crypto";
import type { ChatAiSettings } from "@/lib/ai/chat-settings";
import type { ChatHandler } from "./chat";
import type { HarnessState } from "./chat-experts";
import type { GateRuleId } from "./chat-gate";

export const RECENT_TEAM_CHAT_DAYS = 7;

export function rolloutBucket(chatId: string): number {
  return parseInt(createHash("sha256").update(chatId).digest("hex").slice(0, 8), 16) % 100;
}

export type StartInput = { chatId: string; email: string; claudeConfigured: boolean; recentTeamChat: boolean; harness: HarnessState };
export type StartDecision = { handler: ChatHandler; rule: GateRuleId };

const team = (rule: GateRuleId): StartDecision => ({ handler: "team", rule });

export function startDecision(s: ChatAiSettings, input: StartInput): StartDecision {
  if (!s.enabled) return team("switched_off");
  if (!input.claudeConfigured) return team("not_configured");
  if (input.recentTeamChat) return team("recent_team_chat");
  if (input.harness === "broken") return team("harness");
  if (s.testEmails.includes(input.email.trim().toLowerCase())) return { handler: "ai", rule: "test_emails" };
  if (input.harness === "unapproved") return team("unapproved");
  return { handler: rolloutBucket(input.chatId) < s.sharePercent ? "ai" : "team", rule: "share" };
}

export function chatHandlerAtStart(s: ChatAiSettings, input: StartInput): ChatHandler {
  return startDecision(s, input).handler;
}
