import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { ChatSender } from "@/lib/support/chat";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/zh-sg/support",
}));

const { MessageBubble, AiTyping, handoffNote, handoffNoteIndex } = await import("./support-chat-parts");
const { chatStaysOpenAt } = await import("./ai-reply-body");

const REPLY = "Two options:\n\n- **Mpillow Basic** in set heights\n- Mpillow Premium, fitted for you\n\n[Book a fitting](/appointments)";

const bubble = (sender: ChatSender, body: string) =>
  renderToString(
    <MessageBubble
      message={{ id: "1", sender, body, staffName: sender === "staff" ? "Darren" : null, createdAt: "2026-12-17T06:00:00Z" }}
      showMeta={false}
    />,
  );

const anchors = (html: string) => [...html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]);

describe("an AI reply in the chat", () => {
  it("renders the list, the bold fact and an internal link with the chat's language prefix, in the same tab", () => {
    const html = bubble("ai", REPLY);
    expect(html).toMatch(/<ul[^>]*>\s*<li[^>]*><strong[^>]*>Mpillow Basic<\/strong> in set heights<\/li>/);
    const [link] = anchors(html);
    expect(link).toContain('href="/zh-sg/appointments"');
    expect(link).not.toContain("target=");
    expect(html).not.toContain("**");
    expect(html).not.toContain("whitespace-pre-wrap");
  });

  it("opens a page the chat is hidden on in a new tab, and a site address as its path", () => {
    const html = bubble("ai", "[Your orders](/account/orders) or [the FAQ](https://mpillow.com/faq)");
    const [orders, faq] = anchors(html);
    expect(orders).toContain('href="/zh-sg/account/orders"');
    expect(orders).toContain('target="_blank"');
    expect(orders).toContain('rel="noopener noreferrer"');
    expect(faq).toContain('href="/zh-sg/faq"');
    expect(chatStaysOpenAt("/appointments")).toBe(true);
    expect(chatStaysOpenAt("/mp-config")).toBe(false);
  });

  it.each([
    "[Get a free pillow][b]\n\n[b]: /free-pillow",
    "[Book a fitting][b]\n\n[b]: //evil.example",
    "[Book a fitting][b]\n\n[b]: &#104;ttps://evil.example",
    "[Book a fitting](&#104;ttps://evil.example)",
    "[Email us](mailto:someone@evil.example)",
    "[Track your parcel](https://track.example/1)",
    "[Book](//evil.example/book)",
    "<https://evil.example>",
  ])("renders no anchor for %j, only its words", (text) => {
    const html = bubble("ai", text);
    expect(anchors(html)).toEqual([]);
    expect(html).not.toMatch(/href=|\[b\]:/);
  });

  it("renders no image, script, heading or table", () => {
    const html = bubble("ai", '<img src="x" onerror="alert(1)"> ![pic](/a.png) <script>alert(1)</script>\n\n# Big\n\n[bad](javascript:alert(1))');
    expect(html).not.toMatch(/<img|<script|<h1|onerror/);
    expect(html).not.toContain("javascript:");
  });
});

describe("a tracking link from a lookup", () => {
  const TRACK = "https://track.example/MP-20261201-0001";
  const withLinks = (body: string, trackingLinks?: string[]) =>
    renderToString(
      <MessageBubble
        message={{ id: "1", sender: "ai", body, staffName: null, createdAt: "2026-12-17T06:00:00Z", trackingLinks }}
        showMeta={false}
      />,
    );

  it("is a link that opens in a new tab when the reply's allowed links name it", () => {
    const html = withLinks(`It is **Shipped**. [Track your parcel](${TRACK}) or [Free pillow](https://evil.example)`, [TRACK]);
    const found = anchors(html);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(`href="${TRACK}"`);
    expect(found[0]).toContain('target="_blank"');
    expect(found[0]).toContain('rel="noopener noreferrer nofollow"');
    expect(html).not.toContain("evil.example");
  });

  it("F5: stays plain words under any other wording, even with the same URL", () => {
    const html = withLinks(`[Claim your refund](${TRACK})`, [TRACK]);
    expect(anchors(html)).toEqual([]);
    expect(html).toContain("Claim your refund");
  });

  it("stays plain words when it is not in the allowed links", () => {
    expect(anchors(withLinks(`[Track your parcel](${TRACK})`))).toEqual([]);
    expect(anchors(withLinks(`[Track your parcel](${TRACK})`, ["https://track.example/other"]))).toEqual([]);
  });

  it("is never shown for a customer or Team row", () => {
    const html = renderToString(
      <MessageBubble
        message={{ id: "1", sender: "staff", body: `[Track your parcel](${TRACK})`, staffName: "Darren", createdAt: "2026-12-17T06:00:00Z", trackingLinks: [TRACK] }}
        showMeta={false}
      />,
    );
    expect(anchors(html)).toEqual([]);
  });
});

describe("customer and Team rows", () => {
  for (const sender of ["customer", "staff"] as const) {
    it(`show a ${sender} row's markdown as the literal characters, with no link`, () => {
      const html = bubble(sender, REPLY);
      expect(anchors(html)).toEqual([]);
      expect(html).not.toMatch(/<strong|<ul|<li/);
      expect(html).toContain("**Mpillow Basic**");
      expect(html).toContain("[Book a fitting](/appointments)");
      expect(html).toContain("whitespace-pre-wrap");
    });
  }
});

describe("typing and Handoff", () => {
  it("tells a screen reader the AI is typing, and stills the dots under reduced motion", () => {
    const html = renderToString(<AiTyping />);
    expect(html).toMatch(/role="status"[^>]*aria-live="polite"[^>]*>AI assistant is typing</);
    expect(html).toContain("motion-safe:animate-bounce");
    expect(html).not.toMatch(/(?<!motion-safe:)animate-bounce/);
  });

  it("says when the team will reply, inside and outside Team hours", () => {
    const soon = new Date(Date.now() + 3 * 86_400_000).toISOString();
    expect(handoffNote({ open: true, closesAt: new Date(Date.now() + 3_600_000).toISOString(), nextOpening: soon })).toBe(
      "I've passed this to the team. They usually reply within a few minutes.",
    );
    expect(handoffNote({ open: false, closesAt: null, nextOpening: soon })).toMatch(
      /^I've passed this to the team\. They're back \w+ at \d+(:\d\d)?[ap]m and will reply here, and by email if you've left\.$/,
    );
  });

  it("sits after the last message before the Handoff, and not for a Team takeover", () => {
    const m = (at: string) => ({ createdAt: at });
    const msgs = [m("2026-12-17T06:00:00Z"), m("2026-12-17T06:00:05Z"), m("2026-12-17T06:03:00Z")];
    expect(handoffNoteIndex(msgs, { handoffReason: "failed", handedOffAt: "2026-12-17T06:01:00Z" })).toBe(1);
    expect(handoffNoteIndex(msgs, { handoffReason: null, handedOffAt: null })).toBe(-1);
    expect(handoffNoteIndex(msgs, { handoffReason: "staff_replied", handedOffAt: "2026-12-17T06:01:00Z" })).toBe(-1);
  });
});
