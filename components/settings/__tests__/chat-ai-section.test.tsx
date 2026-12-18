import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatAiPanel, chatAiFormFrom, chatAiSettingsFromForm } from "../chat-ai-section";
import { CHAT_AI_DEFAULTS, ChatAiSettingsSchema } from "@/lib/ai/chat-settings";

const render = (opts: { configured?: boolean; enabled?: boolean; usage?: string[] | null } = {}) =>
  renderToStaticMarkup(
    <ChatAiPanel
      value={chatAiFormFrom({ ...CHAT_AI_DEFAULTS, enabled: opts.enabled ?? false })}
      onChange={() => {}}
      configured={opts.configured ?? true}
      saving={false}
      onSave={() => {}}
      {...("usage" in opts ? { usage: opts.usage } : {})}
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

describe("this month's figures on the panel", () => {
  it("shows the lines the page read, and says so when it couldn't read them", () => {
    expect(render({ usage: ["3 AI replies, about US$0.12", "1 handed to the team: 1 the AI failed"] })).toContain(
      "1 handed to the team: 1 the AI failed",
    );
    expect(render({ usage: null })).toContain("Couldn&#x27;t read this month&#x27;s figures.");
  });

  it("says the marks cover the last 12 months, with the figures read or not", () => {
    for (const usage of [["General: 3 replies, 1 marked wrong by the team"], null]) {
      const html = render({ usage });
      expect(html).toContain("last 12 months");
      expect(html).toContain("counted in the month of the reply, not the month of the mark");
      expect(html).toContain("/wrong in Telegram");
    }
  });
});
