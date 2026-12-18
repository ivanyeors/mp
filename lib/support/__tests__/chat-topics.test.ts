import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHAT_HARNESS_DIR, parseChatHarness } from "@/lib/support/chat-experts";
import { HANDOFF_REASONS } from "@/lib/support/chat";
import { handoffHeader } from "@/lib/support/chat-notices";
import { decideRoute, routerSchema, routerSystemText } from "@/lib/support/chat-router";
import { CHAT_TOPICS, cleanGenericQuestion, tagsFromRouter } from "@/lib/support/chat-topics";
import { FLAG_PRIORITY } from "@/lib/support/chat-fixed-replies";
import { ROUTE_PRODUCT } from "./fake-route";

const harness = parseChatHarness(CHAT_HARNESS_DIR);
if (!harness.ok) throw new Error(harness.problems.join("; "));

describe("cleanGenericQuestion", () => {
  it.each([
    "Can jane@example.com change it?",
    "Where is MP-20261216-0042?",
    "Call me on 9123 4567",
    "My card 4111 1111 1111 1111",
    "Is S1234567D on file?",
    "See https://t.example/1",
    "Is it on www.example.com?",
    "Who is @mpillow on Instagram?",
    "Is 12.34 the price?",
    "Is it 1,200?",
    "Sent on 12/34/56?",
    "Is size １２３４ left?",
    "Is example.com/pillows yours?",
    "What is bit.ly/abc?",
    "Is the mpillow.com-only discount still on?",
    "Is janetan.com_shop yours?",
    "Is example.com2 yours?",
    "Do you sell pillows.Also bolsters?",
    "Which size\nsuits me?",
    "",
    "   ",
    "x".repeat(151),
  ])("refuses %j", (text) => {
    expect(cleanGenericQuestion(text)).toBeNull();
  });

  it.each(["Which size suits a side sleeper?", "Do you deliver on Sundays?", "Is a 100 night trial offered?", "Can I buy 2 covers?", "Is the 200 cm bolster sold?", "I sleep on my side. Which size suits me?"])(
    "keeps %j",
    (text) => {
      expect(cleanGenericQuestion(text)).toBe(text);
    },
  );

  it("trims, and keeps 150 characters", () => {
    expect(cleanGenericQuestion("  Do you deliver on Sundays?  ")).toBe("Do you deliver on Sundays?");
    expect(cleanGenericQuestion("a".repeat(150))).toBe("a".repeat(150));
  });
});

describe("tagsFromRouter", () => {
  const base = { flags: [] as string[], generic_question: "Do you sell pillow sprays?" };
  it("keeps the sentence only for 'other'", () => {
    expect(tagsFromRouter({ ...base, topics: ["delivery"] })).toEqual({ topics: ["delivery"], generic_question: null });
    expect(tagsFromRouter({ ...base, topics: ["other", "care"] })).toEqual({ topics: ["other", "care"], generic_question: "Do you sell pillow sprays?" });
    expect(tagsFromRouter({ ...base, topics: ["other"], generic_question: "Email me at a@b.co" })).toEqual({ topics: ["other"], generic_question: null });
  });

  it("stores nothing for a Flag, no topic, three topics or a repeat; drops unknown ids", () => {
    expect(tagsFromRouter({ ...base, flags: ["health"], topics: ["sizing_and_fit"] })).toBeNull();
    expect(tagsFromRouter({ ...base, topics: [] })).toBeNull();
    expect(tagsFromRouter({ ...base, topics: ["care", "prices", "payment"] })).toBeNull();
    expect(tagsFromRouter({ ...base, topics: ["care", "care"] })).toBeNull();
    expect(tagsFromRouter({ ...base, topics: ["pillow_sprays"] })).toBeNull();
    expect(tagsFromRouter({ ...base, topics: ["pillow_sprays", "care"] })).toEqual({ topics: ["care"], generic_question: null });
  });
});

describe("the list lives once", () => {
  it("has fewer than 20 topics, unique ids, and ends with other", () => {
    const ids = CHAT_TOPICS.map((t) => t.id);
    expect(ids.length).toBeLessThan(20);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.at(-1)).toBe("other");
  });

  it("the Router's system block lists every topic id, and the schema's enum is CHAT_TOPICS", () => {
    const system = routerSystemText(harness);
    for (const t of CHAT_TOPICS) expect(system).toContain(`- ${t.id}: ${t.asks}`);
    const schema = routerSchema(harness);
    expect(schema.properties.topics.items.enum).toEqual(CHAT_TOPICS.map((t) => t.id));
    expect(schema.properties.flags.items.enum).toEqual([...FLAG_PRIORITY]);
    expect(schema.properties.parts.items.properties.expert.enum).toEqual(["product", "fittings", "orders", "returns", "account"]);
  });

  it("the schema closes every object and uses no keyword structured outputs refuse", () => {
    const schema = routerSchema(harness);
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.parts.items.additionalProperties).toBe(false);
    expect(JSON.stringify(schema)).not.toMatch(/maxItems|minItems|maxLength|minLength|minimum|maximum/);
  });

  it("the Router's system block does not change between calls, so it caches", () => {
    expect(routerSystemText(harness)).toBe(routerSystemText(parseChatHarness(CHAT_HARNESS_DIR) as typeof harness));
  });
});

describe("decideRoute", () => {
  it("fails three parts for three different Experts, and two for one", () => {
    const parts = (...experts: string[]) => experts.map((expert) => ({ expert, question: "q" }));
    expect(decideRoute({ ...ROUTE_PRODUCT, parts: parts("a", "b", "c") })).toEqual({ kind: "failed", detail: "router_parts" });
    expect(decideRoute({ ...ROUTE_PRODUCT, parts: parts("a", "a") })).toEqual({ kind: "failed", detail: "router_parts" });
    expect(decideRoute({ ...ROUTE_PRODUCT, parts: parts("a", "b") })).toEqual({ kind: "answer", expert: "a", question: "q", firstTwoOnly: false, secondPart: true });
    expect(decideRoute({ ...ROUTE_PRODUCT, parts: parts("a", "b"), more: true })).toMatchObject({ firstTwoOnly: false, secondPart: true });
    expect(decideRoute({ ...ROUTE_PRODUCT, more: true })).toMatchObject({ kind: "answer", firstTwoOnly: true, secondPart: false });
  });

  it("lets a Flag win over bad parts, unclear and a part", () => {
    const parts = ["a", "b", "c"].map((expert) => ({ expert, question: "q" }));
    expect(decideRoute({ ...ROUTE_PRODUCT, parts, unclear: true, flags: ["wants_person", "privacy"] })).toEqual({ kind: "fixed", flag: "privacy" });
  });
});

describe("company/chat/flags.md", () => {
  const migration = readFileSync("supabase/migrations/20261217180000_support_chat_ai_replies.sql", "utf8");
  const listed = /support_chats_handoff_reason_check check \(\s*handoff_reason in \(([^)]*)\)/.exec(migration)?.[1] ?? "";
  const dbReasons = [...listed.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);

  it("every Flag's reason is in the migration's handoff_reason list and in HANDOFF_REASONS", () => {
    expect(dbReasons.length).toBeGreaterThan(10);
    for (const f of Object.values(harness.flags)) {
      expect(dbReasons).toContain(f.reason);
      expect(HANDOFF_REASONS).toContain(f.reason);
    }
  });

  it("each Flag's notice head is the one the Handoff notice uses for its reason", () => {
    for (const f of Object.values(harness.flags)) expect(handoffHeader(f.reason).startsWith(f.head)).toBe(true);
  });

  it("copies each reply word for word from the PRD's approved table", () => {
    const prd = readFileSync(".claude/PRD-chat-ai-replies/chat-ai-replies-prd.md", "utf8");
    const approved = prd.slice(prd.indexOf("## Fixed replies (approved 2026-12-17)"), prd.indexOf("## Who can ask what"));
    for (const e of [...Object.values(harness.flags), ...Object.values(harness.lines)]) expect(approved).toContain(`| "${e.reply}" |`);
  });

  it("holds the owner-approved wording, all approved", () => {
    expect(harness.unapproved).toEqual([]);
    expect(harness.flags.wants_person.reply).toBe("Of course. I've asked the team to join.");
    expect(harness.lines.more_questions.reply).toBe("That's your first two questions. Send the next one and I'll take it from there.");
    expect(harness.flags.distress.reply).toContain("call 995");
    expect(harness.flags.distress.reply).toContain("Samaritans of Singapore are on 1767 at any hour");
  });
});
