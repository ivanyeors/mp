import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PrivacyPolicyPage from "./page";

const html = renderToString(await PrivacyPolicyPage({ params: Promise.resolve({ lang: "en-sg" }) }));
const plain = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
const text = plain(html);

function section(title: string): string {
  const found = html.split(/<section[^>]*>/).map(plain).find((s) => s.trim().startsWith(title));
  if (!found) throw new Error(`no section ${title}`);
  return found;
}

const chatItem = () => html.match(/<li[^>]*id="website-chat"[^>]*>([^<]*)<\/li>/)?.[1].replace(/&quot;/g, '"') ?? "";

describe("the privacy policy on the Website chat (PRD chat-ai-replies slice 09)", () => {
  it("names the website chat, its AI assistant, Anthropic and the 12-month deletion, and no longer the contact form", () => {
    for (const phrase of ["website chat", "AI assistant", "Anthropic", "12 months"]) expect(text).toContain(phrase);
    expect(text).not.toMatch(/contact form/i);
    expect(text).not.toMatch(/Contact Us page/i);
  });

  it("names Anthropic as a service provider in section 6", () => {
    expect(section("6. How we share personal data")).toContain(
      "An AI service provider (Anthropic) that writes the first replies in our website chat",
    );
  });

  it("says in section 4 what is sent to Anthropic, where, for how long, and that a person can be asked", () => {
    const item = chatItem();
    expect(section("4. How we use your personal data")).toContain(item.slice(0, 60));
    expect(item).toContain("An AI assistant writes the first replies");
    expect(item).toContain("the text of your chat messages");
    expect(item).toContain(
      "if the chat is linked to your customer record (you are signed in, or the email you verified in the chat matches our customer records) and started less than 24 hours ago",
    );
    expect(item).toContain(
      "your own orders (order number, items, status, courier, tracking link and dates), appointments (type, time and place), returns (reference, order number, status, outcome and dates) and points balance",
    );
    expect(item).toContain("outside Singapore");
    expect(item).toContain("does not use it to train its models");
    expect(item).toContain('"Talk to the team"');
  });

  it("states Anthropic's 30-day deletion with its two-year exception for flagged content, as ADR 0047 records", () => {
    expect(chatItem()).toContain(
      "Anthropic deletes it within 30 days, unless its safety systems flag it, in which case it can be kept for up to two years.",
    );
    expect(chatItem()).not.toMatch(/keeps it for up to 30 days/);
  });

  it("says masking covers the customer's own chat messages, no more", () => {
    expect(chatItem()).toContain(
      "Before we store your chat messages or send them to Anthropic, we remove card numbers and NRIC or FIN numbers that we recognise in them.",
    );
  });

  it("deletes chats at 12 months in section 8 and says plainly that the team's copies are kept longer", () => {
    const retention = section("8. How long we keep personal data");
    expect(retention).toContain("We delete each website chat, with its messages, 12 months after its last message.");
    expect(retention).toContain("internal messaging group");
    expect(retention).toContain("a copy of each chat transcript we email is sent to our team's email inboxes");
    expect(retention).not.toContain("support inbox");
    expect(retention).toContain("are not deleted with the chat and are kept longer");
  });

  it("says a rights request typed into the chat goes to the team, not the AI", () => {
    expect(section("11. Your rights and choices")).toContain(
      "If you make one of these requests in our website chat, the AI assistant does not act on it. Our team reads the request and answers you.",
    );
  });

  it("points privacy requests to the website chat in section 14", () => {
    expect(section("14. Contact us")).toContain("Website chat: use the chat on this website");
  });

  it("states no contractual safeguard for Anthropic in section 9 until the owner's transfer check is recorded", () => {
    const crossBorder = section("9. Cross-border transfers");
    expect(crossBorder).not.toContain("Anthropic");
    expect(crossBorder).not.toContain("data processing agreement");
  });

  it("moved the effective date to the day the chat wording ships", () => {
    const date = text.match(/Effective date: (\d{1,2} \w+ \d{4})/)?.[1];
    expect(date).toBeDefined();
    expect(date).not.toBe("5 July 2026");
    expect(Date.parse(`${date} UTC`)).toBeGreaterThanOrEqual(Date.parse("17 December 2026 UTC"));
  });
});
