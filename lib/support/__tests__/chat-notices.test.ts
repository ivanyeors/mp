import { describe, expect, it } from "vitest";
import { renderAiReply, renderChatFollowUp } from "@/lib/support/chat-notices";

const chat = { id: "3f9a2c41-7d0e-4b8a-9c55-1e2f3a4b5c6d", name: "Jane", email: "jane@example.com", auth_user_id: null };

describe("renderAiReply", () => {
  it("marks an AI reply in the Telegram thread as the AI assistant, not the customer", () => {
    expect(renderAiReply(chat, "  Most people choose Mpillow Premium.\n")).toBe(
      "🤖 #3F9A2C · AI assistant\nMost people choose Mpillow Premium.",
    );
    expect(renderAiReply(chat, "x")).not.toBe(renderChatFollowUp(chat, "x"));
  });
});
