import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findClaims } from "@/lib/claims";
import { FLAG_PRIORITY } from "@/lib/support/chat-fixed-replies";
import { SUPPORT_CHAT_RETENTION_MONTHS } from "@/lib/support/chat-retention";
import { cleanGenericQuestion, tagsFromRouter } from "@/lib/support/chat-topics";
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

const itemById = (id: string) => plain(html.match(new RegExp(`<li[^>]*id="${id}"[^>]*>([^<]*)</li>`))?.[1] ?? "").trim();
const chatItem = () => itemById("website-chat");
const topicsItem = () => itemById("chat-topics");

const prd = readFileSync(join(process.cwd(), ".claude/PRD-chat-ai-replies/chat-ai-replies-prd.md"), "utf8");
const proposed = (label: string) => prd.match(new RegExp(`^- \\*\\*${label}:\\*\\* "(.+)"$`, "m"))?.[1];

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

describe("the privacy policy on Chat topics (PRD chat-ai-replies slice 19)", () => {
  it("adds a section 4 item, after the chat item, on topics, personal details and the 12-month deletion, with no health claim", () => {
    const item = topicsItem();
    const howWeUse = section("4. How we use your personal data");
    expect(howWeUse).toContain(item);
    expect(howWeUse.indexOf(item)).toBeGreaterThan(howWeUse.indexOf(chatItem()));
    for (const phrase of ["topics", "personal details", "12 months"]) expect(item).toContain(phrase);
    expect(findClaims(item)).toEqual([]);
  });

  it("says Anthropic also sorts chat questions by topic in section 6", () => {
    expect(section("6. How we share personal data")).toContain(
      "An AI service provider (Anthropic) that writes the first replies in our website chat and sorts chat questions by topic, as described in Section 4",
    );
    expect(findClaims(section("6. How we share personal data"))).toEqual([]);
  });

  it("ships exactly the wording recorded in the PRD for the owner, with its approval status", () => {
    expect(prd).toMatch(/### Privacy wording for topic tagging \(slice 19\)\n\nStatus: (proposed 2026-12-18, awaiting the owner's approval|approved by the owner on \d{4}-\d{2}-\d{2})\./);
    expect(proposed("Section 4 item")).toBe(topicsItem());
    expect(text).toContain(proposed("Section 6 item"));
  });

  it("claims no monthly totals or other keeping that the code does not do yet (slice 17 builds them)", () => {
    expect(text).not.toMatch(/monthly totals/i);
    expect(topicsItem()).not.toMatch(/each question|every question|are kept/);
  });

  it("states only what chat-topics.ts refuses and keeps, and the retention the sweep uses", () => {
    expect(topicsItem()).toContain("we do not keep a summary that contains an @ sign, four or more digits or a web address");
    for (const refused of [
      "Can a@b help?",
      "Is size 1234 left?",
      "Is it 12-34?",
      "Does it cost 1,200?",
      "Was it sent on 12/34/56?",
      "Is size １２３４ left?",
      "See www.example.com",
      "Is example.com/pillows yours?",
      "What is bit.ly/abc?",
      "Is the mpillow.com-only discount still on?",
      "Is janetan.com_shop yours?",
      "Is example.com2 yours?",
    ]) {
      expect(cleanGenericQuestion(refused)).toBeNull();
    }
    for (const kept of ["Is the 200 cm bolster sold?", "I sleep on my side. Which size suits me?"]) expect(cleanGenericQuestion(kept)).toBe(kept);
    expect(topicsItem()).toContain("one or two topics");
    expect(tagsFromRouter({ flags: [], topics: ["care", "prices", "payment"], generic_question: "" })).toBeNull();
    expect(topicsItem()).toContain(`delete them with the chat, ${SUPPORT_CHAT_RETENTION_MONTHS} months after its last message`);
  });

  it("names every Flag among the messages that get no topics, and the code stores none for them", () => {
    const flagWords = { health: "a health question", privacy: "a privacy request", distress: "a sign of distress", language: "a message in another language", wants_person: "a request for a person" };
    for (const flag of FLAG_PRIORITY) {
      expect(topicsItem()).toContain(flagWords[flag]);
      expect(tagsFromRouter({ flags: [flag], topics: ["care"], generic_question: "" })).toBeNull();
    }
  });
});

describe("the privacy policy on Star catch (PRD star-catch)", () => {
  const server = readFileSync(join(process.cwd(), "lib/star-catch/server.ts"), "utf8");
  const migration = readFileSync(join(process.cwd(), "supabase/migrations/20261221100000_star_catch.sql"), "utf8");

  it("says in section 3 what a round stores and that the leaderboard shows a first name and last initial, with a way to hide", () => {
    const item = itemById("star-catch");
    for (const phrase of ["Star catch", "taps", "score", "public leaderboard", "first name and the first letter of your last name", "hide yourself"]) {
      expect(item).toContain(phrase);
    }
    expect(section("3. Personal data we collect")).toContain(item);
  });

  it("names the guest cookie in section 7 with the lifetime the code sets", () => {
    const days = Number(server.match(/GUEST_COOKIE_MAX_AGE_S = (\d+) \* 24 \* 60 \* 60;/)?.[1]);
    expect(days).toBeGreaterThan(0);
    const cookies = section("7. Cookies and similar technologies");
    expect(cookies).toContain("A game cookie");
    expect(cookies).toContain("HTTP-only");
    expect(cookies).toContain(`for up to ${days} days`);
    expect(cookies).toContain("We remove the cookie once they are added");
  });

  it("gives in section 8 the same days the database sweep deletes on", () => {
    const guestDays = migration.match(/customer_id is null and started_at < now\(\) - interval '(\d+) days'/)?.[1];
    const ownDays = migration.match(/r\.finished_at < now\(\) - interval '(\d+) days'/)?.[1];
    expect(guestDays).toBeDefined();
    expect(ownDays).toBeDefined();
    const kept = section("8. How long we keep personal data");
    expect(kept).toContain(`rounds played without signing in ${guestDays} days after they are played`);
    expect(kept).toContain(`delete the other rounds after ${ownDays} days`);
  });

  it("carries an effective date no earlier than the day the game was built", () => {
    const date = text.match(/Effective date: (\d{1,2} \w+ \d{4})/)?.[1];
    expect(Date.parse(`${date} UTC`)).toBeGreaterThanOrEqual(Date.parse("21 December 2026 UTC"));
  });
});
