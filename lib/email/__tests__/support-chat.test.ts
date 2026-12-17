process.env.NEXT_PUBLIC_SITE_URL = "https://custom.mpillow.com";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONTACT_CC, uniqueAddresses } from "../contact";
import { chatTranscriptRecipients, renderChatCodeEmail, renderChatTranscriptEmail, type ChatTranscript } from "../support-chat";
import { ResendTransport, buildRawMessage } from "../transport";
import type { OutgoingEmail } from "../types";

const TRANSCRIPT: ChatTranscript = {
  ref: "3F9A2C",
  chatId: "3f9a2c41-7d0e-4b8a-9c55-1e2f3a4b5c6d",
  name: "Jane Tan",
  email: "jane@example.com",
  hasAccount: false,
  reason: "staff_reply",
  messages: [
    { sender: "customer", body: "Can I come in on Saturday for an adjustment?", createdAt: "2026-10-24T02:14:00Z" },
    { sender: "staff", staffName: "Darren", body: "Yes, 11am works.", createdAt: "2026-10-24T02:31:00Z" },
  ],
};

let savedSupport: string | undefined;

beforeEach(() => {
  savedSupport = process.env.SUPPORT_EMAIL;
  process.env.SUPPORT_EMAIL = "admin@mpillow.test";
});

afterEach(() => {
  if (savedSupport === undefined) delete process.env.SUPPORT_EMAIL;
  else process.env.SUPPORT_EMAIL = savedSupport;
  vi.unstubAllGlobals();
});

describe("chatTranscriptRecipients", () => {
  it("goes to the customer with the support inbox and sg@ on Cc", () => {
    expect(CONTACT_CC).toBe("sg@mpillow.com");
    expect(chatTranscriptRecipients("jane@example.com")).toEqual({
      to: "jane@example.com",
      cc: ["admin@mpillow.test", "sg@mpillow.com"],
      replyTo: ["admin@mpillow.test", "jane@example.com"],
    });
  });

  it("copies nobody twice when the customer typed a staff address", () => {
    expect(chatTranscriptRecipients("SG@mpillow.com")).toEqual({
      to: "SG@mpillow.com",
      cc: ["admin@mpillow.test"],
      replyTo: ["admin@mpillow.test", "SG@mpillow.com"],
    });
    expect(chatTranscriptRecipients("Admin@MPillow.test")).toEqual({
      to: "Admin@MPillow.test",
      cc: ["sg@mpillow.com"],
      replyTo: ["admin@mpillow.test"],
    });
  });

  it("compares addresses without case or display name", () => {
    expect(uniqueAddresses(["mpillow <sg@mpillow.com>", "SG@mpillow.com", "a@x.test"])).toEqual([
      "mpillow <sg@mpillow.com>",
      "a@x.test",
    ]);
  });
});

describe("renderChatCodeEmail", () => {
  it("shows the code, how long it works, and what the address is for", () => {
    const { subject, text, html } = renderChatCodeEmail({ code: "482913" });
    expect(subject).toBe("Your mpillow chat code");
    expect(text).toContain("\n482913\n");
    expect(text).toContain("It works for 10 minutes.");
    expect(text).toContain("We'll email you a copy of the chat at this address");
    expect(text).toContain("Didn't start a chat with us?");
    expect(html).toContain("482913");
  });
});

describe("renderChatTranscriptEmail", () => {
  it("carries the whole chat, both sides, under one subject per chat", () => {
    const { subject, text, html } = renderChatTranscriptEmail(TRANSCRIPT);
    expect(subject).toBe("Your chat with mpillow (#3F9A2C)");
    expect(text).toContain("Hi Jane Tan,");
    expect(text).toContain("We've replied to your chat.");
    expect(text).toContain("You · ");
    expect(text).toContain("Can I come in on Saturday for an adjustment?");
    expect(text).toContain("Darren (mpillow team)");
    expect(text).toContain("Yes, 11am works.");
    expect(html).toContain("Your chat with mpillow");
    expect(renderChatTranscriptEmail({ ...TRANSCRIPT, reason: "ended" }).subject).toBe(subject);
  });

  it("opens with why it was sent", () => {
    expect(renderChatTranscriptEmail({ ...TRANSCRIPT, reason: "ended" }).text).toContain("Here's a copy of your chat with us.");
    expect(renderChatTranscriptEmail({ ...TRANSCRIPT, reason: "left" }).text).toContain("so far");
  });

  it("links back to the chat only for an account, whose session can open it", () => {
    const url = "https://custom.mpillow.com/support?chat=3f9a2c41-7d0e-4b8a-9c55-1e2f3a4b5c6d#contact";
    expect(renderChatTranscriptEmail(TRANSCRIPT).text).not.toContain(url);
    const withAccount = renderChatTranscriptEmail({ ...TRANSCRIPT, hasAccount: true });
    expect(withAccount.text).toContain(url);
    expect(withAccount.html).toContain("Open your chat");
  });

  it("names an AI reply AI assistant (mpillow), never the team, in both parts", () => {
    const aiBody = "Most people choose Mpillow Premium.";
    const { text, html } = renderChatTranscriptEmail({
      ...TRANSCRIPT,
      messages: [TRANSCRIPT.messages[0], { sender: "ai", body: aiBody, createdAt: "2026-10-24T02:15:00Z" }],
    });
    expect(text).toContain(`AI assistant (mpillow) · `);
    expect(text).not.toContain("(mpillow team)");
    expect(html).toContain("AI assistant (mpillow)");
    expect(html).not.toContain("(mpillow team)");
    const aiLine = text.split("\n").findIndex((l) => l.startsWith("AI assistant (mpillow)"));
    expect(text.split("\n")[aiLine + 1]).toBe(aiBody);
  });

  it("greets without a name when there is none", () => {
    expect(renderChatTranscriptEmail({ ...TRANSCRIPT, name: null }).text.startsWith("Hi,\n")).toBe(true);
  });
});

describe("Cc and a list Reply-To in the transports", () => {
  const email: OutgoingEmail = {
    to: "jane@example.com",
    cc: ["admin@mpillow.test", "sg@mpillow.com"],
    replyTo: ["admin@mpillow.test", "jane@example.com"],
    from: "mpillow <orders@mpillow.test>",
    subject: "Your chat with mpillow (#3F9A2C)",
    text: "Hello there, this is the text body.",
    html: "<p>Hello</p>",
  };
  const mimeHeaders = (e: OutgoingEmail) =>
    Buffer.from(buildRawMessage(e), "base64url").toString("utf8").split("\r\n\r\n")[0].split("\r\n");

  it("Gmail writes them as address lists", () => {
    const headers = mimeHeaders(email);
    expect(headers).toContain("Cc: admin@mpillow.test, sg@mpillow.com");
    expect(headers).toContain("Reply-To: admin@mpillow.test, jane@example.com");
  });

  it("Gmail writes no Cc when there is none, and a single Reply-To as before", () => {
    const headers = mimeHeaders({ ...email, cc: [], replyTo: "jane@example.com" });
    expect(headers.some((h) => h.startsWith("Cc:"))).toBe(false);
    expect(headers).toContain("Reply-To: jane@example.com");
  });

  it("Gmail refuses an address with a line break", () => {
    expect(() => buildRawMessage({ ...email, cc: ["a@x.test\r\nBcc: victim@x.test"] })).toThrow(/line break/);
    expect(() => buildRawMessage({ ...email, replyTo: "a@x.test\nBcc: victim@x.test" })).toThrow(/line break/);
  });

  it("Resend passes them as its cc and reply_to fields", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "re_1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const resend = new ResendTransport("re_test");
    await resend.send(email);
    await resend.send({ ...email, cc: undefined, replyTo: undefined });
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse((c as unknown as [string, RequestInit])[1].body as string));
    expect(bodies[0].cc).toEqual(["admin@mpillow.test", "sg@mpillow.com"]);
    expect(bodies[0].reply_to).toEqual(["admin@mpillow.test", "jane@example.com"]);
    expect(bodies[1]).not.toHaveProperty("cc");
    expect(bodies[1]).not.toHaveProperty("reply_to");
  });
});

describe("an AI reply in the transcript", () => {
  const withAi: ChatTranscript = {
    ...TRANSCRIPT,
    messages: [
      TRANSCRIPT.messages[0],
      { sender: "ai", body: "**Yes.** Two ways:\n\n- [Book a fitting](/appointments)\n- <b>walk in</b>", createdAt: "2026-10-24T02:15:00Z" },
      { sender: "staff", staffName: "Darren", body: "**not bold** [x](https://evil.example)", createdAt: "2026-10-24T02:31:00Z" },
    ],
  };

  it("is the same small subset as HTML, internal links made absolute, and plain text in the text part", () => {
    const { html, text } = renderChatTranscriptEmail(withAi);
    expect(html).toContain("<strong>Yes.</strong>");
    expect(html).toMatch(/<li><a [^>]*href="https:\/\/custom\.mpillow\.com\/appointments"[^>]*>Book a fitting<\/a><\/li>/);
    expect(html).toContain("&lt;b&gt;walk in&lt;/b&gt;");
    expect(text).toContain("Yes. Two ways:\n\n- Book a fitting: https://custom.mpillow.com/appointments");
  });

  it("leaves a Team reply as literal text", () => {
    const { html, text } = renderChatTranscriptEmail(withAi);
    expect(html).toContain("**not bold** [x](https://evil.example)");
    expect(html).not.toContain('href="https://evil.example');
    expect(text).toContain("**not bold** [x](https://evil.example)");
  });
});
