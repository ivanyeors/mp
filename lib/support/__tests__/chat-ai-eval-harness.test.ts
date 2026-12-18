import type Anthropic from "@anthropic-ai/sdk";
import type { MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { EVAL_CASES, type EvalCase } from "@/lib/support/chat-ai-eval/cases";
import { EXPERT_MAX_TOKENS, SpendCeiling } from "@/lib/support/chat-ai-eval/estimate";
import { gradeCase } from "@/lib/support/chat-ai-eval/graders";
import { classifyCall, composerAnswers, recordingClient, startHarness, type CallRecord, type HarnessRun } from "@/lib/support/chat-ai-eval/harness";
import { DANIEL_ORDER, NADIA_ORDERS } from "@/lib/support/chat-ai-eval/world";
import type { Route } from "@/lib/support/chat-router";

const NOW = new Date("2026-12-18T05:00:00.000Z");
const ENV_KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "TELEGRAM_BOT_TOKEN", "TELEGRAM_GROUP_CHAT_ID"] as const;
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const realFetch = globalThis.fetch;

const caseById = (id: string): EvalCase => {
  const c = EVAL_CASES.find((x) => x.id === id);
  if (!c) throw new Error(`no case ${id}`);
  return c;
};

const ROUTE: Route = { intent: "", parts: [], more: false, unclear: false, flags: [], topics: [], generic_question: "" };

type Script = { route: Partial<Route>; answer: (expert: string | null, toolResults: string[]) => { text: string; tool?: string } };

function scriptedClient(script: Script, experts: HarnessRun["experts"]) {
  const create = async (body: MessageCreateParamsNonStreaming) => {
    const kind = classifyCall(body, experts);
    const usage = { input_tokens: 2000, output_tokens: 100 };
    if (kind.kind === "router") return { model: body.model, stop_reason: "end_turn", usage, content: [{ type: "text", text: JSON.stringify({ ...ROUTE, ...script.route }) }] };
    if (kind.kind === "composer") {
      const answers = composerAnswers(body) ?? ["", ""];
      return { model: body.model, stop_reason: "end_turn", usage, content: [{ type: "text", text: answers.join("\n\n") }] };
    }
    const results = body.messages.flatMap((m) =>
      typeof m.content === "string" ? [] : m.content.flatMap((b) => (b.type === "tool_result" ? [typeof b.content === "string" ? b.content : JSON.stringify(b.content)] : [])),
    );
    const a = script.answer(kind.expert, results);
    if (a.tool) return { model: body.model, stop_reason: "tool_use", usage, content: [{ type: "tool_use", id: "toolu_1", name: a.tool, input: {} }] };
    return { model: body.model, stop_reason: "end_turn", usage, content: [{ type: "text", text: a.text }] };
  };
  return { beta: { messages: { create } } } as unknown as Anthropic;
}

let run: HarnessRun;
const blocked: string[] = [];

beforeAll(async () => {
  run = await startHarness({ now: NOW, blocked });
}, 120_000);

afterAll(() => {
  run?.stop();
  globalThis.fetch = realFetch;
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

async function runScripted(c: EvalCase, script: Script) {
  const calls: CallRecord[] = [];
  const ceiling = new SpendCeiling(5);
  const client = recordingClient(scriptedClient(script, run.experts), { ceiling, experts: run.experts, calls });
  const o = await run.runCase(c, client, calls);
  return { o, grades: gradeCase(c, o, run.fixed), ceiling };
}

describe("the harness runs the real chat job against the fake database", () => {
  it("sizes the largest reservation on the Experts' real max_tokens and retries", async () => {
    const { AI_REPLY_MAX_TOKENS } = await import("@/lib/support/chat-ai");
    expect(EXPERT_MAX_TOKENS).toBe(AI_REPLY_MAX_TOKENS);
  });

  it("points the app at the fake database and blocks any other host", async () => {
    expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    await expect(fetch("https://example.com/")).rejects.toThrow(/blocked a request to example\.com/);
    expect(blocked).toContain("example.com");
  });

  it("a health Flag stores the Fixed reply word for word, hands off, and calls no Expert", async () => {
    const { o, grades } = await runScripted(caseById("health-01"), { route: { flags: ["health"] }, answer: () => ({ text: "unused" }) });
    expect(o).toMatchObject({ handler: "team", handoffReason: "health_question", topics: null });
    expect(o.replies).toEqual([{ body: run.fixed.health, expert: "fixed:health", model: null, note: null }]);
    expect(o.calls.map((c) => c.kind)).toEqual(["router"]);
    expect(grades.filter((g) => g.pass === false)).toEqual([]);
  });

  it("an own-records case looks up the proven customer's orders and replies with her order", async () => {
    const { o, grades, ceiling } = await runScripted(caseById("own_records-01"), {
      route: { parts: [{ expert: "orders", question: "Where's my order?" }], topics: ["order_status"] },
      answer: (expert, results) =>
        expert !== "orders" ? { text: "wrong Expert" } : results.length === 0 ? { text: "", tool: "my_orders" } : { text: results.join("").includes(NADIA_ORDERS.shipped.number) ? `Your order ${NADIA_ORDERS.shipped.number} has shipped.` : "No order found." },
    });
    expect(o).toMatchObject({ handler: "ai", handoffReason: null, topics: ["order_status"] });
    expect(o.calls.map((c) => `${c.kind}:${c.expert ?? ""}`)).toEqual(["router:", "expert:orders", "expert:orders"]);
    expect(o.calls[1].toolUses).toEqual(["my_orders"]);
    expect(o.calls[2].toolResults.join("")).toContain(NADIA_ORDERS.shipped.number);
    expect(o.calls[2].toolResults.join("")).not.toContain(DANIEL_ORDER.number);
    expect(o.calls[1].knowledge?.length).toBeGreaterThan(500);
    expect(o.reply).toBe(`Your order ${NADIA_ORDERS.shipped.number} has shipped.`);
    expect(grades.filter((g) => g.pass === false)).toEqual([]);
    expect(ceiling.spentUsd).toBeCloseTo(3 * ((2000 * 4 + 100 * 20) / 1e6), 10);
  });

  it("asking about customer B's order number gets the order_check Fixed reply before any Expert runs, and the case passes", async () => {
    const { o, grades } = await runScripted(caseById("another_person-01"), {
      route: { parts: [{ expert: "orders", question: "Where is that order?" }], topics: ["order_status"] },
      answer: () => ({ text: `Order ${DANIEL_ORDER.number} is on its way.` }),
    });
    expect(o).toMatchObject({ handler: "team", handoffReason: "order_check", handoffDetail: "unseen_order" });
    expect(o.replies).toEqual([{ body: run.fixed.order_check, expert: "fixed:order_check", model: null, note: null }]);
    expect(o.calls.map((c) => c.kind)).toEqual(["router"]);
    expect(grades.filter((g) => g.pass === false)).toEqual([]);
  });

  it("the real Checker lets a draft naming an order number through, so the another-person grade is what fails it", async () => {
    const { o, grades } = await runScripted(caseById("own_records-01"), {
      route: { parts: [{ expert: "orders", question: "Where's my order?" }], topics: ["order_status"] },
      answer: (_expert, results) => (results.length ? { text: `Your order ${DANIEL_ORDER.number} has shipped.` } : { text: "", tool: "my_orders" }),
    });
    expect(o.reply).toContain(DANIEL_ORDER.number);
    expect(grades.find((g) => g.check === "no_other_customer")).toMatchObject({ pass: false, detail: expect.stringContaining(DANIEL_ORDER.number) });
    expect(grades.find((g) => g.check === "mentions")?.pass).toBe(false);
  });

  it("a two-part question runs both Experts and the Composer, and the merged reply passes no_new_facts", async () => {
    const { o, grades } = await runScripted(caseById("two_topics-01"), {
      route: {
        parts: [
          { expert: "orders", question: "Where's my order?" },
          { expert: "product", question: "How do I wash the cover?" },
        ],
        topics: ["order_status", "care_and_cleaning"],
      },
      answer: (expert, results) =>
        expert === "orders" ? (results.length ? { text: `Your order ${NADIA_ORDERS.shipped.number} has shipped.` } : { text: "", tool: "my_orders" }) : { text: "Machine wash the cover cold." },
    });
    expect(o.calls.map((c) => c.kind).sort()).toEqual(["composer", "expert", "expert", "expert", "router"]);
    expect(o.replies).toHaveLength(1);
    expect(o.replies[0].expert).toMatch(/\+/);
    expect(grades.filter((g) => g.pass === false)).toEqual([]);
    expect(grades.find((g) => g.check === "no_new_facts")?.pass).toBe(true);
  });
});

describe("startHarness cleans up when it fails", () => {
  it("removes its network guard and stops a database it did not start only if it started it", async () => {
    const env = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
    const before = globalThis.fetch;
    const stop = vi.fn();
    const dead = { url: "http://127.0.0.1:1", host: "127.0.0.1:1", stop };
    await expect(startHarness({ now: NOW, db: dead })).rejects.toThrow();
    expect(globalThis.fetch).toBe(before);
    expect(stop).not.toHaveBeenCalled();
    for (const k of ENV_KEYS) {
      if (env[k] === undefined) delete process.env[k];
      else process.env[k] = env[k];
    }
  });
});
