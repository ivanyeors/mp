import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AI_CHAT_FIGURES_PATH, ChatAiPanel, chatAiFormFrom, chatAiSettingsFromForm, shareWords } from "../chat-ai-section";
import { parseAnalyticsTab } from "@/app/[lang]/settings/analytics/tabs";
import { CHAT_AI_DEFAULTS, ChatAiSettingsSchema, RECENT_TEAM_CHAT_DAYS } from "@/lib/ai/chat-settings";

const render = (opts: { configured?: boolean; enabled?: boolean; sharePercent?: number } = {}) =>
  renderToStaticMarkup(
    <ChatAiPanel
      value={chatAiFormFrom({ ...CHAT_AI_DEFAULTS, enabled: opts.enabled ?? false, sharePercent: opts.sharePercent ?? 0 })}
      onChange={() => {}}
      configured={opts.configured ?? true}
      saving={false}
      onSave={() => {}}
    />,
  );

describe("the website chat AI panel", () => {
  it("names each setting in a few plain words", () => {
    const html = render();
    for (const label of [
      "AI answers new chats",
      "Chats the AI answers",
      "Test emails",
      "Max AI replies",
      "Per chat",
      "Per day, whole site",
      "Per day, one person",
    ]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("Off. Every chat goes to the team.");
  });

  it("says, when on, that a recent chat with the team skips the AI", () => {
    expect(render({ enabled: true })).toContain(`Skips anyone who chatted with the team in the last ${RECENT_TEAM_CHAT_DAYS} days.`);
  });

  it("sets the share with a slider that says what the number means", () => {
    const html = render({ sharePercent: 40 });
    expect(html).toContain('role="slider"');
    expect(html).toContain("right:60%");
    expect(html).toContain('aria-valuetext="40%, 40 in 100 new chats"');
    expect(html).toContain("40%");
    expect(html).toContain("40 in 100 new chats");
    expect(html).not.toContain('id="chat-ai-share" type="number"');
    expect([0, 40, 100].map(shareWords)).toEqual(["Test emails only", "40 in 100 new chats", "Every new chat"]);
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

describe("the panel's figures", () => {
  it("live on Analytics, behind a link to the AI chat tab", () => {
    const html = render();
    expect(html).toContain('href="/en-sg/settings/analytics?tab=ai-chat"');
    expect(html).toContain("AI chat figures in Analytics");
    expect(parseAnalyticsTab(new URL(AI_CHAT_FIGURES_PATH, "https://x").searchParams.get("tab") ?? "")).toBe("ai-chat");
    expect(html).not.toContain("This month");
  });

  it("keeps the note on limits behind an info button", () => {
    const html = render();
    expect(html).toContain('aria-label="About the limits"');
    expect(html).not.toContain("Day means the last 24 hours");
  });
});
