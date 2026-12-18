import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CHAT_AI_DEFAULTS, type ChatAiSettings } from "@/lib/ai/chat-settings";
import { chatHandlerAtStart, rolloutBucket } from "@/lib/support/chat-ai-rollout";

const on = (patch: Partial<ChatAiSettings> = {}): ChatAiSettings => ({
  ...CHAT_AI_DEFAULTS,
  enabled: true,
  testEmails: ["tester@example.com"],
  ...patch,
});
const chatId = "6f1c2a9e-0c55-4a8f-9a57-6c1f0e1d2b3a";
const input = (patch: Partial<Parameters<typeof chatHandlerAtStart>[1]> = {}) => ({
  chatId,
  email: "someone@example.com",
  claudeConfigured: true,
  recentTeamChat: false,
  harness: "ok" as const,
  ...patch,
});

describe("chatHandlerAtStart", () => {
  it.each([
    ["switch off, even for a test email at share 100", on({ enabled: false, sharePercent: 100 }), input({ email: "tester@example.com" }), "team"],
    ["Claude not configured, even for a test email", on({ sharePercent: 100 }), input({ email: "tester@example.com", claudeConfigured: false }), "team"],
    ["share 0 with a test email", on(), input({ email: "tester@example.com" }), "ai"],
    ["share 0 with a test email in another case, with spaces", on(), input({ email: "  Tester@EXAMPLE.com " }), "ai"],
    ["share 100", on({ sharePercent: 100 }), input(), "ai"],
    ["share 0 without a test email", on(), input(), "team"],
    ["a recent team chat, even for a test email at share 100", on({ sharePercent: 100 }), input({ email: "tester@example.com", recentTeamChat: true }), "team"],
    ["a broken company/chat, even for a test email at share 100", on({ sharePercent: 100 }), input({ email: "tester@example.com", harness: "broken" }), "team"],
    ["an unapproved Fixed reply, for a test email", on({ sharePercent: 100 }), input({ email: "tester@example.com", harness: "unapproved" }), "ai"],
    ["an unapproved Fixed reply, at share 100 without a test email", on({ sharePercent: 100 }), input({ harness: "unapproved" }), "team"],
  ] as const)("%s", (_label, settings, args, want) => {
    expect(chatHandlerAtStart(settings, args)).toBe(want);
  });

  it("puts between 25% and 35% of 1,000 random chats in a share of 30, and the same chat always the same way", () => {
    const ids = Array.from({ length: 1000 }, () => randomUUID());
    const first = ids.map((id) => chatHandlerAtStart(on({ sharePercent: 30 }), input({ chatId: id })));
    const ai = first.filter((h) => h === "ai").length;
    expect(ai).toBeGreaterThanOrEqual(250);
    expect(ai).toBeLessThanOrEqual(350);
    const again = ids.map((id) => chatHandlerAtStart(on({ sharePercent: 30 }), input({ chatId: id })));
    expect(again).toEqual(first);
  });

  it("buckets a chat by the first 8 hex digits of its id's SHA-256, mod 100", () => {
    expect(rolloutBucket("abc")).toBe(0xba7816bf % 100);
    expect(chatHandlerAtStart(on({ sharePercent: 30 }), input({ chatId: "abc" }))).toBe(0xba7816bf % 100 < 30 ? "ai" : "team");
  });
});
