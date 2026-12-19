import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatAiPanel, chatAiFormFrom, chatAiSettingsFromForm, shareWords } from "../chat-ai-section";
import { CHAT_AI_DEFAULTS, ChatAiSettingsSchema, RECENT_TEAM_CHAT_DAYS } from "@/lib/ai/chat-settings";
import type { ChatAiMonth } from "@/lib/support/chat-ai-usage";

const render = (opts: { configured?: boolean; enabled?: boolean; sharePercent?: number; month?: ChatAiMonth | null } = {}) =>
  renderToStaticMarkup(
    <ChatAiPanel
      value={chatAiFormFrom({ ...CHAT_AI_DEFAULTS, enabled: opts.enabled ?? false, sharePercent: opts.sharePercent ?? 0 })}
      onChange={() => {}}
      configured={opts.configured ?? true}
      saving={false}
      onSave={() => {}}
      {...("month" in opts ? { month: opts.month } : {})}
    />,
  );

const topic = { toTeam: 0, toTeamWhy: "", blocked: 0, blockedWhy: "", unhelpful: 0, wrong: 0, sentAsTwo: null };
const month: ChatAiMonth = {
  replies: 137,
  fixedReplies: 16,
  cost: "US$0.24",
  uncosted: 0,
  handoffs: [
    { label: "Needs the team to act", count: 12 },
    { label: "Asked for a person", count: 3 },
  ],
  topics: [
    { ...topic, name: "Product and sizing", replies: 54, toTeam: 6, toTeamWhy: "3 not in the Chat knowledge, 3 the AI failed", unhelpful: 8, wrong: 3 },
    { ...topic, name: "Two-part replies", replies: 27, sentAsTwo: 3 },
  ],
};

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
      "No AI replies yet this month.",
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

describe("this month's figures on the panel", () => {
  it("shows tiles, a bar per handoff reason and a row per topic, and says so when it couldn't read them", () => {
    const html = render({ month });
    for (const text of ["AI replies", "137", "16 fixed", "To the team", "15", "US$0.24", "Why it went to the team", "Needs the team to act", "Product and sizing", "3 sent as two"]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('title="3 not in the Chat knowledge, 3 the AI failed"');
    expect(html).not.toContain("No AI replies yet this month.");
    expect(render({ month: null })).toContain("Couldn&#x27;t read this month&#x27;s figures.");
  });

  it("draws each bar against the largest in its chart", () => {
    const shares = [...render({ month }).matchAll(/width:calc\(\(100% - 3rem\) \* ([\d.]+)\)/g)].map((m) => Number(m[1]));
    expect(shares).toEqual([1, 0.25, 1, 0.5]);
  });

  it("keeps the notes on marks and limits behind an info button", () => {
    const html = render({ month });
    expect(html).toContain('aria-label="About these figures"');
    expect(html).toContain('aria-label="About the limits"');
    expect(html).not.toContain("deleted after 12 months");
  });
});
