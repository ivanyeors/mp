import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import type { ChatMessageView } from "@/lib/support/chat";
import type { SupportChatState } from "./support-chat-engine";
import { chatStatusLine, countReplies, joinBannerIndex } from "./support-chat-parts";
import SupportChatWindow from "./support-chat-window";
import type { ActiveChat } from "./use-support-chat";

const at = (min: number) => `2026-12-17T02:${String(min).padStart(2, "0")}:00Z`;
const customer: ChatMessageView = { id: "1", sender: "customer", body: "Which size fits me?", staffName: null, createdAt: at(1) };
const ai: ChatMessageView = { id: "2", sender: "ai", body: "AIBODY Most people choose Mpillow Premium.", staffName: null, createdAt: at(2) };
const staff: ChatMessageView = { id: "3", sender: "staff", body: "STAFFBODY Darren here, happy to help.", staffName: "Darren", createdAt: at(3) };

function active(messages: ChatMessageView[]): ActiveChat {
  return {
    chat: { id: "c1", ref: "AB12CD", status: "open", name: "Ann", email: "ann@example.com", hasAccount: false, createdAt: at(0), endedAt: null, handler: "team", aiTyping: false, handoffReason: null, handedOffAt: null, handoffUnposted: false },
    token: "tok",
    messages,
    delivered: true,
  };
}

function render(messages: ChatMessageView[]): string {
  const state = {
    chat: { me: { status: "anon" }, active: active(messages), verified: null, error: null },
    view: "open",
    setView: () => {},
    draft: "",
    setDraft: () => {},
    unread: 0,
  } as unknown as SupportChatState;
  return renderToString(<SupportChatWindow state={state} />);
}

const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&");

function bubble(html: string, marker: string): string {
  const end = html.indexOf(marker);
  const start = html.lastIndexOf('class="flex items-start gap-2.5"', end);
  return text(html.slice(start, end + marker.length));
}

describe("an AI reply in the Website chat window", () => {
  const html = render([customer, ai, staff]);

  it("labels the AI bubble AI assistant and the Team bubble mpillow team, never the other way", () => {
    const aiBubble = bubble(html, "AIBODY");
    const staffBubble = bubble(html, "STAFFBODY");
    expect(aiBubble).toContain("AI assistant · mpillow");
    expect(aiBubble).not.toContain("mpillow team");
    expect(staffBubble).toContain("Darren · mpillow team");
    expect(staffBubble).not.toContain("AI assistant");
  });

  it("reads each bubble's sender label before its text", () => {
    const aiBubble = bubble(html, "AIBODY");
    expect(aiBubble.indexOf("AI assistant")).toBeGreaterThanOrEqual(0);
    expect(aiBubble.indexOf("AI assistant")).toBeLessThan(aiBubble.indexOf("AIBODY"));
  });

  it("gives the AI its own avatar, not the chat notes' sparkles or a letter", () => {
    const aiBubble = html.slice(html.lastIndexOf('class="flex items-start gap-2.5"', html.indexOf("AIBODY")), html.indexOf("AIBODY"));
    expect(aiBubble).toContain("lucide-bot");
    expect(aiBubble).not.toContain("lucide-sparkles");
  });

  it("shows the join banner once, after the AI reply and before the Team reply, in a live region", () => {
    const banners = html.match(/<p[^>]*>Darren from the mpillow team joined<\/p>/g) ?? [];
    expect(banners).toHaveLength(1);
    expect(banners[0]).toContain('aria-live="polite"');
    const pos = html.indexOf("from the mpillow team joined");
    expect(pos).toBeGreaterThan(html.indexOf("AIBODY"));
    expect(pos).toBeLessThan(html.indexOf("STAFFBODY"));
  });

  it("names the chat window without promising the team", () => {
    const label = html.match(/<section[^>]*aria-label="([^"]*)"/)?.[1];
    expect(label).toBe("Your chat with mpillow");
    expect(label).not.toMatch(/team/i);
  });

  it("shows no join banner when no AI spoke first", () => {
    expect(render([customer, staff])).not.toContain("joined");
    expect(render([customer, ai])).not.toContain("joined");
  });
});

describe("join banner position", () => {
  it("is the first Team reply after an AI reply, only once", () => {
    expect(joinBannerIndex([customer, ai, staff, staff])).toBe(2);
    expect(joinBannerIndex([customer, staff, ai, staff])).toBe(-1);
    expect(joinBannerIndex([customer, ai])).toBe(-1);
  });
});

describe("status line and unread count with an AI last message", () => {
  it("says the AI assistant replied", () => {
    expect(chatStatusLine(active([customer, ai]), null)).toBe("AI assistant replied · Chat #AB12CD");
    expect(chatStatusLine(active([customer, ai, staff]), null)).toBe("Darren replied · Chat #AB12CD");
  });

  it("counts AI and Team replies as unread, not the customer's own", () => {
    expect(countReplies([customer, ai])).toBe(1);
    expect(countReplies([customer, ai, staff, customer])).toBe(2);
    expect(countReplies([customer])).toBe(0);
  });
});
