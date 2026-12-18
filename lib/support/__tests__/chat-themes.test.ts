import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import matter from "gray-matter";
import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeClaude, type FakeAnswer } from "@/lib/ai/__tests__/fake-claude";
import { CHAT_AI_DEFAULTS, chatAiSettingsToRows } from "@/lib/ai/chat-settings";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { CHAT_HARNESS_DIR } from "../chat-experts";
import {
  THEME_MIN_CUSTOMERS,
  readThemesFile,
  runChatThemeGrouping,
  themeMonthsFromRows,
  themesCopyText,
  themesFromAnswer,
  themesRequestText,
  type ThemeQuestion,
} from "../chat-themes";

type Row = Record<string, unknown>;

const NOW = new Date("2026-12-03T02:00:00.000Z");
const NOV = (i: number) => new Date(Date.UTC(2026, 10, 10, 4, 0, i)).toISOString();

let n = 0;
function seed(spec: { chat: string; email: string; question: string }[], enabled = true): FakeDb {
  const chats = new Map<string, string>();
  for (const s of spec) chats.set(s.chat, s.email);
  return {
    site_settings: chatAiSettingsToRows({ ...CHAT_AI_DEFAULTS, enabled }),
    support_chat_ai_testers: [],
    support_chats: [...chats].map(([id, email]) => ({ id, email })),
    support_chat_messages: spec.flatMap((s, i) => [
      {
        id: ++n,
        chat_id: s.chat,
        sender: "customer",
        body: `raw body ${i} from ${s.email} marker RAWQ7Z`,
        topics: ["other"],
        generic_question: s.question,
        created_at: NOV(i),
      },
      { id: ++n, chat_id: s.chat, sender: "customer", body: "Where is my order MP-20261216-0042?", topics: ["order_status"], generic_question: null, created_at: NOV(i) },
      { id: ++n, chat_id: s.chat, sender: "ai", body: "ai reply marker AIQ7Z", topics: null, generic_question: null, created_at: NOV(i) },
    ]),
    support_chat_theme_months: [],
  };
}

const admin = (db: FakeDb) => {
  const fake = fakeSupabaseAdmin(db);
  return {
    from: (table: string) => {
      const q = fake.from(table) as ReturnType<typeof fake.from> & { upsert?: unknown };
      q.upsert = async (row: Row, o: { onConflict: string; ignoreDuplicates?: boolean }) => {
        const list = (db[table] ??= []);
        const found = list.find((r) => r[o.onConflict] === row[o.onConflict]);
        if (found && !o.ignoreDuplicates) Object.assign(found, row);
        if (!found) list.push({ ...row });
        return { error: null };
      };
      return q;
    },
  } as unknown as SupabaseClient;
};

const q = (i: number) => `Do you sell pillow item number ${String.fromCharCode(96 + i)}?`;

const twelve = [
  ...[1, 2, 3, 4, 5].map((i) => ({ chat: `chat-a${i}`, email: `a${i}@one.test`, question: q(i) })),
  { chat: "chat-b6", email: "b6@two.test", question: q(6) },
  { chat: "chat-b7", email: "B6@Two.test ", question: q(7) },
  { chat: "chat-b8", email: "b8@two.test", question: q(8) },
  { chat: "chat-b9", email: "b9@two.test", question: q(9) },
  { chat: "chat-b10", email: "b10@two.test", question: q(10) },
  { chat: "chat-b10", email: "b10@two.test", question: q(11) },
  { chat: "chat-c12", email: "c12@three.test", question: q(12) },
];

const answer = (themes: { name: string; description: string; questions: number[] }[], extra: Partial<FakeAnswer> = {}): FakeAnswer => ({
  text: JSON.stringify({ themes }),
  ...extra,
});
const AB = answer([
  { name: "Pillow sprays", description: "Whether the shop sells a pillow spray.", questions: [1, 2, 3, 4, 5] },
  { name: "Gift wrapping", description: "Whether an order can be gift wrapped.", questions: [6, 7, 8, 9, 10, 11] },
]);

const stored = (db: FakeDb) => db.support_chat_theme_months as Row[];

describe("THEME_MIN_CUSTOMERS", () => {
  it("is five", () => expect(THEME_MIN_CUSTOMERS).toBe(5));
});

describe("runChatThemeGrouping", () => {
  it("keeps a Theme only when five different customers asked it, not five questions or chats", async () => {
    const db = seed(twelve);
    const ai = fakeClaude([AB]);
    const result = await runChatThemeGrouping(admin(db), NOW, { client: ai.client });
    expect(result).toMatchObject({ month: "2026-11", questions: 12, customers: 10, sampled: false, themes: 1 });
    expect(stored(db)).toHaveLength(1);
    expect(stored(db)[0]).toMatchObject({
      month: "2026-11-01",
      questions: 12,
      customers: 10,
      sampled: false,
      themes: [{ name: "Pillow sprays", description: "Whether the shop sells a pillow spray.", customers: 5, questions: 5 }],
    });
  });

  it("sends the numbered Generic questions and nothing else", async () => {
    const db = seed(twelve);
    const ai = fakeClaude([AB]);
    await runChatThemeGrouping(admin(db), NOW, { client: ai.client });
    expect(ai.calls).toHaveLength(1);
    const call = ai.calls[0] as unknown as Row & { messages: { role: string; content: unknown }[]; output_config: Row };
    expect(call.messages).toEqual([{ role: "user", content: twelve.map((s, i) => `${i + 1}. ${s.question}`).join("\n") }]);
    const sent = JSON.stringify(call);
    for (const leak of ["chat-a1", "chat-b10", "@", "one.test", "RAWQ7Z", "AIQ7Z", "raw body", "MP-2026", "order_status"]) expect(sent).not.toContain(leak);
    const file = matter(readFileSync(join(CHAT_HARNESS_DIR, "themes.md"), "utf8"));
    expect(call.system).toBe(file.content.trim());
    expect(call.model).toBe("claude-opus-5-5");
    expect(call.max_tokens).toBe(4000);
    expect(call.output_config).toMatchObject({ effort: "low", format: { type: "json_schema" } });
    expect(ai.options[0]).toMatchObject({ timeout: 60_000, maxRetries: 1 });
  });

  it("stores no question text, chat id or email", async () => {
    const db = seed(twelve);
    await runChatThemeGrouping(admin(db), NOW, { client: fakeClaude([AB]).client });
    const json = JSON.stringify(stored(db));
    for (const leak of ["pillow item", "chat-", "@", ".test"]) expect(json).not.toContain(leak);
    expect(Object.keys(stored(db)[0]).sort()).toEqual(["customers", "grouped_at", "month", "questions", "sampled", "themes"]);
  });

  it("groups once a month: a second run, a run on day 8 and a run with the switch off make no call", async () => {
    const db = seed(twelve);
    const ai = fakeClaude([AB]);
    await runChatThemeGrouping(admin(db), NOW, { client: ai.client });
    expect(await runChatThemeGrouping(admin(db), new Date("2026-12-05T02:00:00.000Z"), { client: ai.client })).toEqual({ skipped: "grouped" });
    expect(ai.calls).toHaveLength(1);

    const fresh = fakeClaude([AB]);
    const day8 = seed(twelve);
    expect(await runChatThemeGrouping(admin(day8), new Date("2026-12-07T16:30:00.000Z"), { client: fresh.client })).toEqual({ skipped: "not_first_week" });
    expect(await runChatThemeGrouping(admin(day8), new Date("2026-12-20T02:00:00.000Z"), { client: fresh.client })).toEqual({ skipped: "not_first_week" });
    const off = seed(twelve, false);
    expect(await runChatThemeGrouping(admin(off), NOW, { client: fresh.client })).toEqual({ skipped: "switched_off" });
    expect(fresh.calls).toHaveLength(0);
    expect(stored(day8)).toEqual([]);
    expect(stored(off)).toEqual([]);
  });

  it("groups the previous Singapore month on the 1st, Singapore time", async () => {
    const db = seed(twelve);
    const ai = fakeClaude([AB]);
    const result = await runChatThemeGrouping(admin(db), new Date("2026-11-30T16:30:00.000Z"), { client: ai.client });
    expect(result).toMatchObject({ month: "2026-11" });
    expect(stored(db)[0].month).toBe("2026-11-01");
  });

  it("stores the month with no Themes and makes no call when fewer than five customers asked", async () => {
    const db = seed([
      { chat: "x1", email: "x1@four.test", question: q(1) },
      { chat: "x2", email: "x2@four.test", question: q(2) },
      { chat: "x3", email: "x3@four.test", question: q(3) },
      { chat: "x4", email: "x4@four.test", question: q(4) },
      { chat: "x5", email: "X4@four.test", question: q(5) },
    ]);
    const ai = fakeClaude([AB]);
    expect(await runChatThemeGrouping(admin(db), NOW, { client: ai.client })).toMatchObject({ questions: 5, customers: 4, themes: 0 });
    expect(ai.calls).toHaveLength(0);
    expect(stored(db)).toEqual([expect.objectContaining({ month: "2026-11-01", questions: 5, customers: 4, themes: [] })]);
  });

  it.each([
    ["a refusal", answer([], { stop_reason: "refusal" })],
    ["a cut-off answer", answer([], { stop_reason: "max_tokens" })],
    ["an answer that is not JSON", { text: "Here are the themes:" }],
    ["an answer outside the schema", { text: JSON.stringify({ themes: [{ name: "x", questions: [1] }] }) }],
    ["sixteen themes", answer(Array.from({ length: 16 }, (_, i) => ({ name: `T${i}`, description: "d", questions: [1] })))],
    ["a timeout", { text: "", error: new Anthropic.APIConnectionTimeoutError() }],
  ] as [string, FakeAnswer][])("stores no row and returns an error on %s", async (_, bad) => {
    const db = seed(twelve);
    const ai = fakeClaude([bad]);
    const result = await runChatThemeGrouping(admin(db), NOW, { client: ai.client });
    expect(result).toHaveProperty("error");
    expect(stored(db)).toEqual([]);
    const retry = fakeClaude([AB]);
    expect(await runChatThemeGrouping(admin(db), new Date("2026-12-04T02:00:00.000Z"), { client: retry.client })).toMatchObject({ themes: 1 });
  });

  it("reports unreadable settings as an error, not as switched off, and makes no call", async () => {
    const db = seed(twelve);
    const broken = admin(db);
    const failing = {
      from: (table: string) =>
        table === "site_settings"
          ? { select: () => ({ in: async () => ({ data: null, error: { message: "connection reset" } }) }) }
          : broken.from(table),
    } as unknown as SupabaseClient;
    const ai = fakeClaude([AB]);
    expect(await runChatThemeGrouping(failing, NOW, { client: ai.client })).toEqual({ error: "settings_unreadable" });
    expect(ai.calls).toHaveLength(0);
    expect(stored(db)).toEqual([]);
  });

  it("stores no row when Claude is not configured", async () => {
    const db = seed(twelve);
    expect(await runChatThemeGrouping(admin(db), NOW, { client: null })).toEqual({ error: "Claude is not configured" });
    expect(stored(db)).toEqual([]);
  });

  it("sends a random 2,000 of a larger month and says it was sampled", async () => {
    const many = Array.from({ length: 2001 }, (_, i) => ({ chat: `m${i}`, email: `m${i % 50}@many.test`, question: `Do you sell model ${String.fromCharCode(97 + (i % 26))}?` }));
    const db = seed(many);
    const ai = fakeClaude([answer([])]);
    const result = await runChatThemeGrouping(admin(db), NOW, { client: ai.client, random: () => 0.5 });
    expect(result).toMatchObject({ questions: 2000, sampled: true });
    const content = (ai.calls[0].messages[0] as { content: string }).content;
    expect(content.split("\n")).toHaveLength(2000);
    expect(stored(db)[0]).toMatchObject({ questions: 2000, sampled: true, themes: [] });
  });

  it("skips a stored question that no longer passes the Generic question rule", async () => {
    const db = seed([...twelve, { chat: "chat-z", email: "z@z.test", question: "Call me on 91234567" }]);
    const ai = fakeClaude([AB]);
    await runChatThemeGrouping(admin(db), NOW, { client: ai.client });
    expect(JSON.stringify(ai.calls[0])).not.toContain("91234567");
  });
});

const people = (count: number): ThemeQuestion[] => Array.from({ length: count }, (_, i) => ({ text: `question ${i + 1}`, customer: `c${i + 1}` }));
const theme = (name: string, questions: number[], description = "Whether the shop sells it.") => ({ name, description, questions });

describe("themesFromAnswer", () => {
  it("counts a question in the first theme that names it and ignores indexes out of range", () => {
    const out = themesFromAnswer({ themes: [theme("First", [1, 2, 3, 4, 5, 999, 0, -1]), theme("Second", [3, 6, 7, 8, 9])] }, people(9));
    expect(out).toEqual([{ name: "First", description: "Whether the shop sells it.", customers: 5, questions: 5 }]);
  });

  it("drops a later theme whose name matches an earlier one in any case, leaving its questions uncounted", () => {
    const out = themesFromAnswer(
      { themes: [theme("Pillow sprays", [1, 2, 3, 4, 5]), theme(" pillow SPRAYS", [6, 7, 8, 9, 10]), theme("Gift wrap", [6, 7, 8, 9, 10])] },
      people(10),
    );
    expect(out.map((t) => [t.name, t.questions])).toEqual([["Gift wrap", 5], ["Pillow sprays", 5]]);
  });

  it("counts a repeated index in one theme once", () => {
    expect(themesFromAnswer({ themes: [theme("One", [1, 1, 2, 3, 4])] }, people(4))).toEqual([]);
  });

  it.each([
    ["a name with an email", theme("Orders for jane@example.com", [1, 2, 3, 4, 5])],
    ["a description with an order number", theme("Orders", [1, 2, 3, 4, 5], "Asked about MP-20261216-0042.")],
    ["a description with a web address", theme("Orders", [1, 2, 3, 4, 5], "Asked about mpillow.com orders.")],
    ["a name over 60 characters", theme("x".repeat(61), [1, 2, 3, 4, 5])],
    ["an empty description", theme("Orders", [1, 2, 3, 4, 5], " ")],
  ])("drops a theme with %s", (_, t) => {
    expect(themesFromAnswer({ themes: [t, theme("Kept", [6, 7, 8, 9, 10])] }, people(10)).map((x) => x.name)).toEqual(["Kept"]);
  });

  it("sorts by customers", () => {
    const out = themesFromAnswer({ themes: [theme("Five", [1, 2, 3, 4, 5]), theme("Six", [6, 7, 8, 9, 10, 11])] }, people(11));
    expect(out.map((t) => [t.name, t.customers])).toEqual([["Six", 6], ["Five", 5]]);
  });
});

describe("the themes file and the read side", () => {
  it("reads company/chat/themes.md with its model", () => {
    expect(readThemesFile()).toMatchObject({ ok: true, model: "claude-opus-5-5" });
    expect(readThemesFile("/nowhere")).toMatchObject({ ok: false });
  });

  it("numbers the questions from 1", () => {
    expect(themesRequestText(people(2))).toBe("1. question 1\n2. question 2");
  });

  it("copies one line per theme", () => {
    const text = themesCopyText({ themes: [{ name: "A", description: "Desc a.", customers: 7, questions: 9 }, { name: "B", description: "Desc b.", customers: 5, questions: 5 }] });
    expect(text.split("\n")).toEqual(["A: Desc a. (7 customers)", "B: Desc b. (5 customers)"]);
  });

  it("drops a stored month whose themes break the schema", () => {
    const good = { month: "2026-11-01", questions: 10, customers: 8, sampled: false, themes: [{ name: "A", description: "D.", customers: 5, questions: 5 }] };
    const bad = { ...good, month: "2026-10-01", themes: [{ name: "A", description: "D.", customers: 2, questions: 2 }] };
    expect(themeMonthsFromRows([good, bad]).map((m) => m.month)).toEqual(["2026-11"]);
  });
});
