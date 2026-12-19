import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ChatAiFigures } from "@/lib/support/chat-ai-usage";
import { analyticsTabText, parseAnalyticsTab } from "../tabs";

vi.mock("../ai-chat-actions", () => ({ getAiChatFigures: vi.fn(async () => null) }));
const { AiChatFigures, CHAT_MARKS_NOTE } = await import("../AiChatTab");

const topic = { toTeam: 0, toTeamWhy: "", blocked: 0, blockedWhy: "", unhelpful: 0, wrong: 0, sentAsTwo: null };
const figures: ChatAiFigures = {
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
const render = (f: ChatAiFigures) => renderToStaticMarkup(<AiChatFigures figures={f} />);

describe("the AI chat tab", () => {
  it("is a tab of its own on Analytics, opened by ?tab=ai-chat", () => {
    expect(parseAnalyticsTab("ai-chat")).toBe("ai-chat");
    expect(analyticsTabText("ai-chat", false).label).toBe("AI chat");
  });

  it("shows tiles, a bar per handoff reason and a row per topic", () => {
    const html = render(figures);
    for (const text of ["AI replies", "137", "16 fixed", "To the team", "15", "US$0.24", "Why it went to the team", "Needs the team to act", "Replies by topic", "Product and sizing", "3 sent as two"]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('title="3 not in the Chat knowledge, 3 the AI failed"');
    expect(html).not.toContain("No AI chat replies in this period.");
  });

  it("draws each bar against the largest in its chart", () => {
    const shares = [...render(figures).matchAll(/width:calc\(\(100% - 3rem\) \* ([\d.]+)\)/g)].map((m) => Number(m[1]));
    expect(shares).toEqual([1, 0.25, 1, 0.5]);
  });

  it("says so when the period has no AI replies or handoffs", () => {
    const html = render({ ...figures, replies: 0, fixedReplies: 0, handoffs: [], topics: [] });
    expect(html).toContain("No AI chat replies in this period.");
    expect(html).not.toContain("Why it went to the team");
  });

  it("warns when some replies could not be costed", () => {
    expect(render({ ...figures, uncosted: 2 })).toContain("2 not costed: model not in the price list.");
    expect(render(figures)).not.toContain("not costed");
  });

  it("keeps the note on marks behind an info button", () => {
    const html = render(figures);
    expect(html).toContain('aria-label="About the marks"');
    expect(html).not.toContain("deleted after 12 months");
    expect(CHAT_MARKS_NOTE).toContain("Chats and marks are deleted after 12 months.");
    expect(CHAT_MARKS_NOTE).toContain("/wrong in Telegram");
  });
});
