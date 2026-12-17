import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatAiPanel, chatAiFormFrom, chatAiSettingsFromForm } from "../chat-ai-section";
import { CHAT_AI_DEFAULTS, ChatAiSettingsSchema } from "@/lib/ai/chat-settings";

const render = (opts: { configured?: boolean; enabled?: boolean } = {}) =>
  renderToStaticMarkup(
    <ChatAiPanel
      value={chatAiFormFrom({ ...CHAT_AI_DEFAULTS, enabled: opts.enabled ?? false })}
      onChange={() => {}}
      configured={opts.configured ?? true}
      saving={false}
      onSave={() => {}}
    />,
  );

describe("the website chat AI panel", () => {
  it("names each setting in plain words", () => {
    const html = render();
    for (const label of [
      "AI replies to new website chats",
      "Share of new chats",
      "Always on for these emails (for testing)",
      "AI replies in one chat",
      "AI reply attempts a day, all chats",
      "AI reply attempts a day, one email",
      "No AI replies yet this month.",
    ]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("Off. Every new chat goes to the team");
  });

  it("says so when Claude is not configured", () => {
    expect(render({ configured: false })).toContain("Until then every new chat goes to the team.");
    expect(render({ configured: true })).not.toContain("Until then every new chat goes to the team.");
  });

  it("sends the test emails one per line, without blank lines, in a shape the route takes", () => {
    const form = { ...chatAiFormFrom(CHAT_AI_DEFAULTS), testEmailsText: "Owner@Example.com\n\n  tester@example.com  \n" };
    const body = chatAiSettingsFromForm(form);
    expect(body.testEmails).toEqual(["Owner@Example.com", "tester@example.com"]);
    expect(ChatAiSettingsSchema.parse(body).testEmails).toEqual(["owner@example.com", "tester@example.com"]);
    expect(chatAiFormFrom(ChatAiSettingsSchema.parse(body)).testEmailsText).toBe("owner@example.com\ntester@example.com");
  });
});
