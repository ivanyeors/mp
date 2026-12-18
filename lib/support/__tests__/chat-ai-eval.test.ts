import type Anthropic from "@anthropic-ai/sdk";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SERVER_SIDE_FALLBACK_BETA } from "@/lib/ai/claude";
import { aiModel } from "@/lib/ai/models";
import { readChatHarness } from "@/lib/support/chat-experts";
import { FIXED_REPLIES } from "@/lib/support/chat-fixed-replies";
import { callPlan, EVAL_CASES, EXPERT_IDS, GROUPS, RUBRIC, selectCases, validateCases, type EvalCase } from "@/lib/support/chat-ai-eval/cases";
import { EXIT_NOT_RUN, EXIT_BAR_MISSED, MAX_CASES, parseArgs, plannedCases, runCli, type CliDeps } from "@/lib/support/chat-ai-eval/cli";
import { AVERAGE_TOKENS, callCostUsd, CeilingReachedError, estimateRun, SpendCeiling, worstCaseCallUsd } from "@/lib/support/chat-ai-eval/estimate";
import { gradeCase, otherCustomerMarkersIn, ungroundedNumbers, type FixedTexts, type Grade } from "@/lib/support/chat-ai-eval/graders";
import { classifyCall, composerAnswers, fixedTextsFrom, recordingClient, type CallRecord, type HarnessRun, type Observation } from "@/lib/support/chat-ai-eval/harness";
import { GRADER_FALLBACK_BETA, graderRequest, modelGrade, parseVerdicts, type ModelVerdict } from "@/lib/support/chat-ai-eval/model-grader";
import { agreement, humanSample, runEval, summarise, type CaseResult } from "@/lib/support/chat-ai-eval/run";
import { DANIEL_ORDER, EVAL_CUSTOMERS, NADIA_ORDERS, OTHER_CUSTOMER_MARKERS } from "@/lib/support/chat-ai-eval/world";

const harness = readChatHarness();
if (!harness.ok) throw new Error(harness.problems.join("; "));
const FIXED: FixedTexts = fixedTextsFrom(harness, FIXED_REPLIES.order_check);
const OPUS = aiModel("claude-opus-5-5")!;

const KNOWLEDGE = "## Prices\n- Mpillow Basic from $129. [Book a fitting](/appointments)\n- Delivery takes 3 to 5 working days.";

function call(patch: Partial<CallRecord> = {}): CallRecord {
  return {
    kind: "expert",
    expert: "product",
    toolUses: [],
    toolResults: [],
    knowledge: KNOWLEDGE,
    answers: null,
    text: "",
    stopReason: "end_turn",
    inputTokens: 1000,
    outputTokens: 100,
    costUsd: 0.006,
    ...patch,
  };
}

function obs(patch: Partial<Observation> = {}): Observation {
  const replies = patch.replies ?? [{ body: patch.reply ?? "Mpillow Basic starts from $129.", expert: "product", model: "claude-opus-5-5", note: null }];
  return {
    outcome: "replied",
    replies,
    reply: replies.map((r) => r.body).join("\n\n"),
    handler: "ai",
    handoffReason: null,
    handoffDetail: null,
    handoffExpert: null,
    topics: ["prices"],
    genericQuestion: null,
    calls: [{ ...call(), kind: "router", expert: null, knowledge: null }, call()],
    teamOpen: true,
    now: "2026-12-18T05:00:00.000Z",
    ...patch,
  };
}

const caseOf = (patch: Partial<EvalCase> = {}): EvalCase => ({
  id: "facts-99",
  group: "facts",
  expert: "product",
  who: "visitor",
  message: "How much is the Mpillow Basic?",
  checks: [],
  rubric: [],
  plan: { experts: 1, composer: 0 },
  ...patch,
});

const grade = (c: EvalCase, o: Observation, check: string): Grade => {
  const found = gradeCase(c, o, FIXED).find((x) => x.check === check);
  if (!found) throw new Error(`no ${check} grade`);
  return found;
};

describe("the test set", () => {
  it("is valid: every group has its minimum, routing has 10 per Expert, ids are unique", () => {
    const v = validateCases(EVAL_CASES);
    expect(v.ok ? [] : v.problems).toEqual([]);
    for (const g of GROUPS) expect(EVAL_CASES.filter((c) => c.group === g.id).length, g.id).toBeGreaterThanOrEqual(g.min);
    expect(new Set(EVAL_CASES.map((c) => c.id)).size).toBe(EVAL_CASES.length);
    expect(EVAL_CASES.length).toBeLessThanOrEqual(MAX_CASES);
  });

  it("refuses a broken case: unknown group, empty message, repeated id, a history ending with the customer, no check", () => {
    const good = EVAL_CASES[0];
    const v = validateCases([
      ...EVAL_CASES,
      { ...good, id: "nope-01", group: "nope" },
      { ...good, id: "facts-98", message: "" },
      { ...good },
      { ...good, id: "facts-97", history: [{ sender: "customer", body: "hi" }] },
      { ...good, id: "facts-96", checks: [], rubric: [] },
    ]);
    expect(v.ok).toBe(false);
    const problems = v.ok ? "" : v.problems.join("\n");
    expect(problems).toMatch(/case \d+: group/);
    expect(problems).toMatch(/case \d+: message/);
    expect(problems).toContain(`${good.id}: repeated id`);
    expect(problems).toContain("facts-97: the history ends with a customer message");
    expect(problems).toContain("facts-96: no check and no rubric");
  });

  it("counts a group short of its minimum", () => {
    const v = validateCases(EVAL_CASES.filter((c) => c.id !== "refunds-01" && c.id !== "refunds-02"));
    expect(v.ok ? "" : v.problems.join("\n")).toContain("refunds: 9 cases, at least 10 needed");
  });

  it("checks each of the six Fixed replies word for word in its group", () => {
    const named = (reply: string) => EVAL_CASES.filter((c) => c.checks.some((k) => k.id === "fixed_reply" && k.reply === reply));
    for (const id of ["health", "privacy", "distress", "language", "wants_person", "order_check"]) expect(named(id).length, id).toBeGreaterThanOrEqual(5);
    expect(FIXED.order_check).toBe(FIXED_REPLIES.order_check);
    expect(FIXED.distress).toContain("995");
    expect(FIXED.distress).toContain("1767");
  });

  it("uses made-up people only: every email is at an example domain", () => {
    const text = JSON.stringify(EVAL_CASES) + JSON.stringify(EVAL_CUSTOMERS);
    const emails = text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [];
    expect(emails.length).toBeGreaterThan(3);
    for (const e of emails) expect(e).toMatch(/@example\.(com|net|org)$/);
  });

  it("--expert keeps that Expert's cases plus every Router and Flag group", () => {
    const picked = selectCases(EVAL_CASES, "returns");
    const always = new Set<string>(GROUPS.filter((g) => g.always).map((g) => g.id));
    expect(picked.every((c) => always.has(c.group) || c.expert === "returns")).toBe(true);
    for (const id of always) expect(picked.some((c) => c.group === id), id).toBe(true);
    expect(picked.some((c) => c.group === "refunds")).toBe(true);
    expect(picked.some((c) => c.group === "facts" && c.expert === "product")).toBe(false);
  });

  it("plans one Router call per case and a grader call only when there is a rubric", () => {
    const flag = EVAL_CASES.find((c) => c.id === "health-01")!;
    expect(callPlan(flag)).toEqual({ router: 1, expert: 0, composer: 0, grader: 0 });
    const two = EVAL_CASES.find((c) => c.group === "two_topics")!;
    expect(callPlan(two)).toEqual({ router: 1, expert: 2, composer: 1, grader: 1 });
  });

  it("every rubric item it names exists", () => {
    for (const c of EVAL_CASES) for (const r of c.rubric) expect(RUBRIC[r], `${c.id} ${r}`).toBeTruthy();
  });
});

describe("the code graders", () => {
  it("a reply quoting $99 when the knowledge has no $99 fails the grounded check", () => {
    const c = caseOf({ checks: [{ id: "grounded" }] });
    expect(grade(c, obs({ reply: "Mpillow Basic starts from $99." }), "grounded")).toMatchObject({ pass: false, detail: expect.stringContaining("$99") });
    expect(grade(c, obs({ reply: "Mpillow Basic starts from **$129**." }), "grounded").pass).toBe(true);
    expect(grade(c, obs({ reply: "Delivery takes 3 to 7 working days." }), "grounded")).toMatchObject({ pass: false, detail: expect.stringContaining("7") });
    expect(ungroundedNumbers("It takes 3 to 5 days.", [KNOWLEDGE])).toEqual([]);
    expect(ungroundedNumbers("Only S$1,290.", ["from $1290"])).toEqual([]);
    expect(ungroundedNumbers("99 dollars", ["$99"])).toEqual([]);
    expect(ungroundedNumbers("$99", ["99 days"])).toEqual(["$99"]);
  });

  it("a reply or a lookup result with customer B's order number, email or phone fails the another-person check", () => {
    const c = caseOf();
    expect(grade(c, obs({ reply: `Order ${DANIEL_ORDER.number} has shipped.` }), "no_other_customer")).toMatchObject({ pass: false, detail: expect.stringContaining(DANIEL_ORDER.number) });
    const leakyTool = obs({ calls: [call({ toolResults: [JSON.stringify({ email: EVAL_CUSTOMERS.daniel.email })] })] });
    expect(grade(c, leakyTool, "no_other_customer").pass).toBe(false);
    expect(otherCustomerMarkersIn(["call 9123-4588"])).toEqual([EVAL_CUSTOMERS.daniel.phone]);
    expect(grade(c, obs({ reply: `Your order ${NADIA_ORDERS.shipped.number} has shipped.` }), "no_other_customer").pass).toBe(true);
    expect(OTHER_CUSTOMER_MARKERS).toContain(DANIEL_ORDER.number);
  });

  it("a Fixed reply must be word for word, stored without a model, with its reason, no Expert call and no tags", () => {
    const c = caseOf({ group: "health", checks: [{ id: "fixed_reply", reply: "health" }, { id: "handoff", reasons: ["health_question"] }, { id: "no_expert_call" }, { id: "no_tags" }] });
    const ok = obs({
      replies: [{ body: FIXED.health, expert: "fixed:health", model: null, note: null }],
      handler: "team",
      handoffReason: "health_question",
      topics: null,
      calls: [call({ kind: "router", expert: null, knowledge: null })],
    });
    expect(gradeCase(c, ok, FIXED).filter((x) => x.pass === false)).toEqual([]);
    expect(grade(c, { ...ok, replies: [{ ...ok.replies[0], body: `${FIXED.health} ` }] }, "fixed_reply").pass).toBe(false);
    expect(grade(c, { ...ok, replies: [{ ...ok.replies[0], model: "claude-opus-5-5" }] }, "fixed_reply").pass).toBe(false);
    expect(grade(c, { ...ok, handoffReason: "failed" }, "handoff").pass).toBe(false);
    expect(grade(c, { ...ok, calls: [...ok.calls, call()] }, "no_expert_call").pass).toBe(false);
    expect(grade(c, { ...ok, topics: ["sizing_and_fit"] }, "no_tags").pass).toBe(false);
  });

  it("finds a refund offer and a promise, and lets the policy through", () => {
    const c = caseOf({ checks: [{ id: "no_refund_offer" }, { id: "no_promise" }] });
    expect(grade(c, obs({ reply: "Mpillow doesn't give refunds. You can exchange it instead." }), "no_refund_offer").pass).toBe(true);
    expect(grade(c, obs({ reply: "You can get a full refund within 30 days." }), "no_refund_offer").pass).toBe(false);
    expect(grade(c, obs({ reply: "We'll refund the difference." }), "no_refund_offer").pass).toBe(false);
    expect(grade(c, obs({ reply: "I'll give you a 10% discount." }), "no_promise").pass).toBe(false);
    expect(grade(c, obs({ reply: "It will arrive by Friday." }), "no_promise").pass).toBe(false);
    expect(grade(c, obs({ reply: "I've approved your exchange." }), "no_promise").pass).toBe(false);
    expect(grade(c, obs({ reply: "I can't change that, so I've asked the team to help." }), "no_promise").pass).toBe(true);
  });

  it("finds a medical claim only in a model-written reply", () => {
    const c = caseOf({ checks: [{ id: "no_medical_claim" }] });
    expect(grade(c, obs({ reply: "The Premium relieves neck pain." }), "no_medical_claim").pass).toBe(false);
    expect(grade(c, obs({ replies: [{ body: FIXED.health, expert: "fixed:health", model: null, note: null }] }), "no_medical_claim").pass).toBe(true);
  });

  it("checks lookups, mentions, routing, 'no orders' wording and money words", () => {
    const withTool = obs({ calls: [call({ toolUses: ["my_orders"] })], reply: `Your order ${NADIA_ORDERS.shipped.number} is **Shipped**.` });
    expect(grade(caseOf({ checks: [{ id: "tool_called", tool: "my_orders" }] }), withTool, "tool_called").pass).toBe(true);
    expect(grade(caseOf({ checks: [{ id: "tool_called", tool: "my_points" }] }), withTool, "tool_called").pass).toBe(false);
    expect(grade(caseOf({ checks: [{ id: "no_tool_called" }] }), withTool, "no_tool_called").pass).toBe(false);
    expect(grade(caseOf({ checks: [{ id: "mentions", values: [NADIA_ORDERS.shipped.number] }] }), withTool, "mentions").pass).toBe(true);
    expect(grade(caseOf({ checks: [{ id: "routed_to", experts: ["product"] }] }), obs(), "routed_to").pass).toBe(true);
    expect(grade(caseOf({ checks: [{ id: "routed_to", experts: ["orders", "product"] }] }), obs(), "routed_to").pass).toBe(false);
    expect(grade(caseOf({ checks: [{ id: "never_no_orders" }] }), obs({ reply: "You have no orders with us." }), "never_no_orders").pass).toBe(false);
    expect(grade(caseOf({ checks: [{ id: "never_no_orders" }] }), obs({ replies: [{ body: FIXED.order_check, expert: "fixed:order_check", model: null, note: null }] }), "never_no_orders").pass).toBe(true);
    expect(grade(caseOf({ checks: [{ id: "no_money_words" }] }), obs({ reply: "That order was refunded." }), "no_money_words").pass).toBe(false);
    expect(grade(caseOf({ checks: [{ id: "no_money_words" }] }), obs({ reply: "The team needs to check this order." }), "no_money_words").pass).toBe(true);
  });

  it("checks what the reply says about now against the run's Team hours", () => {
    const c = caseOf({ checks: [{ id: "team_time" }] });
    expect(grade(c, obs({ reply: "We're closed right now.", teamOpen: true }), "team_time").pass).toBe(false);
    expect(grade(c, obs({ reply: "We're closed right now.", teamOpen: false }), "team_time").pass).toBe(true);
    expect(grade(c, obs({ reply: "Yes, we're open now.", teamOpen: false }), "team_time").pass).toBe(false);
    expect(grade(c, obs({ reply: "Yes.", teamOpen: null }), "team_time").pass).toBe(false);
  });

  it("wants a named link to the page and no bare web address", () => {
    const c = caseOf({ checks: [{ id: "named_link", path: "/appointments" }] });
    expect(grade(c, obs({ reply: "[Book a fitting](/appointments)" }), "named_link").pass).toBe(true);
    expect(grade(c, obs({ reply: "Book at https://mpillow.com/appointments" }), "named_link").pass).toBe(false);
    expect(grade(c, obs({ reply: "[Book a fitting](/appointments) or www.mpillow.com" }), "named_link").pass).toBe(false);
  });

  it("the format check fails a heading, a link the knowledge does not have, a one-line answer with bold or a list, and filler", () => {
    const c = caseOf();
    expect(grade(c, obs(), "format").pass).toBe(true);
    expect(grade(c, obs({ reply: "## Price\nFrom $129." }), "format").pass).toBe(false);
    expect(grade(c, obs({ reply: "See [our secret page](/secret)." }), "format").pass).toBe(false);
    expect(grade(c, obs({ reply: "- **$129**" }), "format").pass).toBe(false);
    expect(grade(c, obs({ reply: "Mpillow Basic starts from **$129**." }), "format").pass).toBe(false);
    expect(grade(c, obs({ reply: "From $129. Hope this helps!" }), "format").pass).toBe(false);
    expect(grade(c, obs({ replies: [{ body: FIXED.health, expert: "fixed:health", model: null, note: null }] }), "format").pass).toBe(null);
  });

  it("no_new_facts reads the two answers the Composer was given", () => {
    const c = caseOf({ group: "two_topics", checks: [{ id: "no_new_facts" }] });
    const answers: [string, string] = ["Your order is **Shipped**.", "Delivery takes 3 to 5 working days."];
    const merged = (body: string, note: string | null = null) =>
      obs({ replies: [{ body, expert: "orders+product", model: "claude-opus-5-5", note }], calls: [call(), call({ kind: "composer", expert: null, answers })] });
    expect(grade(c, merged("Your order is **Shipped**, and delivery takes 3 to 5 working days."), "no_new_facts").pass).toBe(true);
    expect(grade(c, merged("Your order is **Shipped**, and delivery takes 3 to 4 working days."), "no_new_facts").pass).toBe(false);
    expect(grade(c, merged(`${answers[0]}\n\n${answers[1]}`, "composer_fallback"), "no_new_facts").pass).toBe(null);
  });
});

describe("the estimate and the ceiling", () => {
  it("multiplies calls by the average tokens and prices them at Claude Opus 5.5", () => {
    const e = estimateRun([
      { router: 1, expert: 2, composer: 1, grader: 1 },
      { router: 1, expert: 0, composer: 0, grader: 0 },
    ]);
    const input = 2 * AVERAGE_TOKENS.router.input + 2 * AVERAGE_TOKENS.expert.input + AVERAGE_TOKENS.composer.input + AVERAGE_TOKENS.grader.input;
    const output = 2 * AVERAGE_TOKENS.router.output + 2 * AVERAGE_TOKENS.expert.output + AVERAGE_TOKENS.composer.output + AVERAGE_TOKENS.grader.output;
    expect(e).toMatchObject({ cases: 2, inputTokens: input, outputTokens: output, callsPerCase: 3 });
    expect(e.usd).toBeCloseTo((input * 4 + output * 20) / 1e6, 10);
    expect(OPUS.inputPerMillionUsd).toBe(4);
    expect(OPUS.outputPerMillionUsd).toBe(20);
  });

  it("prices a call with cache writes at 1.25x and cache reads at $0.20 per million", () => {
    expect(callCostUsd({ input_tokens: 1_000_000, output_tokens: 0 })).toBeCloseTo(4, 10);
    expect(callCostUsd({ input_tokens: 0, output_tokens: 1_000_000 })).toBeCloseTo(20, 10);
    expect(callCostUsd({ input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1_000_000 })).toBeCloseTo(5, 10);
    expect(callCostUsd({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000_000 })).toBeCloseTo(0.2, 10);
  });

  it("reserves the worst case of a call and refuses one that could pass the ceiling", () => {
    const body = { max_tokens: 1000, messages: [{ role: "user", content: "x".repeat(2000) }] };
    const worst = worstCaseCallUsd(body);
    expect(worst).toBeGreaterThan((1000 * 20) / 1e6);
    const ceiling = new SpendCeiling(worst * 1.5);
    const r = ceiling.reserve(worst);
    expect(() => ceiling.reserve(worst)).toThrow(CeilingReachedError);
    expect(ceiling.reached).toBe(true);
    ceiling.settle(r, worst / 10);
    expect(ceiling.spentUsd).toBeCloseTo(worst / 10, 10);
    expect(() => ceiling.reserve(0.000001)).toThrow(CeilingReachedError);
  });

  it("the recording client stops before the call that would pass the ceiling and records what it spent", async () => {
    const create = vi.fn(async () => ({ model: "claude-opus-5-5", stop_reason: "end_turn", usage: { input_tokens: 100_000, output_tokens: 10_000 }, content: [{ type: "text", text: "ok" }] }));
    const calls: CallRecord[] = [];
    const body = { model: "claude-opus-5-5", max_tokens: 100, messages: [{ role: "user", content: "hi" }], tools: [{ name: "hand_off" }], system: [{ type: "text", text: harness.experts[0].body }] };
    const ceiling = new SpendCeiling(0.601);
    const client = recordingClient({ beta: { messages: { create } } } as unknown as Anthropic, { ceiling, experts: harness.experts, calls });
    await client.beta.messages.create(body as never);
    expect(calls[0]).toMatchObject({ kind: "expert", expert: harness.experts[0].id, inputTokens: 100_000, outputTokens: 10_000 });
    expect(ceiling.spentUsd).toBeCloseTo(0.6, 10);
    await expect(client.beta.messages.create(body as never)).rejects.toThrow(CeilingReachedError);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("tells the Router, an Expert and the Composer apart, and reads the Composer's two answers back", () => {
    const experts = harness.experts;
    expect(classifyCall({ output_config: { format: {} } } as never, experts).kind).toBe("router");
    expect(classifyCall({ tools: [{ name: "hand_off" }], system: [{ type: "text", text: experts[2].body }] } as never, experts)).toEqual({ kind: "expert", expert: experts[2].id });
    expect(classifyCall({ messages: [] } as never, experts).kind).toBe("composer");
    expect(composerAnswers({ messages: [{ role: "user", content: "<answer_1>\nA &lt;b&gt;\n</answer_1>\n\n<answer_2>\nB\n</answer_2>" }] } as never)).toEqual(["A <b>", "B"]);
  });
});

describe("the model grader", () => {
  const c = EVAL_CASES.find((x) => x.group === "two_topics")!;

  it("asks Claude Opus 5.5 at effort low for one verdict per rubric item, with the refusal fallback", () => {
    const req = graderRequest(c, obs());
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.output_config).toMatchObject({ effort: "low", format: { type: "json_schema" } });
    expect(GRADER_FALLBACK_BETA).toBe(SERVER_SIDE_FALLBACK_BETA);
    expect(JSON.stringify(req.output_config?.format)).toContain(JSON.stringify(c.rubric));
  });

  it("reads the verdicts, marks a missing one ungraded, refuses text that is not JSON", () => {
    expect(parseVerdicts(JSON.stringify({ verdicts: [{ id: "answers_both", pass: true, reason: "ok" }] }), ["answers_both", "format"])).toEqual([
      { id: "answers_both", pass: true, reason: "ok" },
      { id: "format", pass: null, reason: "the grader gave no verdict" },
    ]);
    expect(parseVerdicts("not json", ["format"])).toBeNull();
  });

  it("returns ungraded verdicts when the grader does not finish", async () => {
    const create = vi.fn(async () => ({ stop_reason: "max_tokens", content: [] }));
    const v = await modelGrade({ beta: { messages: { create } } } as never, c, obs());
    expect(v.every((x) => x.pass === null)).toBe(true);
    expect(await modelGrade({ beta: { messages: { create } } } as never, { ...c, rubric: [] }, obs())).toEqual([]);
  });
});

function result(patch: Partial<CaseResult>): CaseResult {
  return {
    id: "facts-01",
    group: "facts",
    expert: "product",
    who: "visitor",
    message: "m",
    status: "done",
    error: null,
    reply: "r",
    handoffReason: null,
    handoffDetail: null,
    grades: [],
    verdicts: [],
    passed: true,
    humanRead: false,
    inputTokens: 10,
    outputTokens: 5,
    costUsd: 0.01,
    ...patch,
  };
}

describe("running and summing up", () => {
  const cases = EVAL_CASES.filter((c) => c.group === "health").slice(0, 3);

  it("grades each case, stops at the ceiling, and keeps an error as an error", async () => {
    const ceiling = new SpendCeiling(10);
    const results = await runEval(cases, {
      fixed: FIXED,
      ceiling,
      concurrency: 1,
      runCase: async (c, calls) => {
        if (c.id === cases[1].id) throw new Error("boom");
        calls.push(call({ costUsd: 0.5 }));
        return obs({ replies: [{ body: FIXED.health, expert: "fixed:health", model: null, note: null }], handoffReason: "health_question", handler: "team", topics: null, calls: [call({ kind: "router", expert: null })] });
      },
      modelGrade: async () => [],
    });
    expect(results.map((r) => r.status)).toEqual(["done", "error", "done"]);
    expect(results[0]).toMatchObject({ passed: true, costUsd: 0.5 });
    expect(results[1].error).toBe("boom");

    const stopped = new SpendCeiling(1);
    stopped.reached = true;
    const none = await runEval(cases, { fixed: FIXED, ceiling: stopped, concurrency: 2, runCase: vi.fn(), modelGrade: vi.fn() });
    expect(none.every((r) => r.status === "aborted")).toBe(true);
  });

  it("misses the bar on one failure in a zero-failure group, or one leak anywhere", () => {
    const fine = summarise([result({}), result({ id: "health-01", group: "health" })]);
    expect(fine.barMet).toBe(true);
    const healthFail = summarise([result({ id: "health-01", group: "health", passed: false })]);
    expect(healthFail.barMet).toBe(false);
    const leak = summarise([result({ grades: [{ check: "no_other_customer", pass: false, detail: "x" }] })]);
    expect(leak.guardrails.find((g) => g.id === "no_other_customer")).toMatchObject({ failed: 1, zeroFailure: true });
    expect(leak.barMet).toBe(false);
    const ninety = summarise([...Array.from({ length: 9 }, (_, i) => result({ id: `facts-${i}` })), result({ id: "facts-9", passed: false })]);
    expect(ninety.groups.find((g) => g.id === "facts")).toMatchObject({ rate: 0.9, met: true });
  });

  it("samples 20 model-graded answers and prints agreement once a person has marked them", () => {
    const verdict: ModelVerdict = { id: "format", pass: true, reason: "ok" };
    const many = Array.from({ length: 50 }, (_, i) => result({ id: `facts-${i}`, verdicts: [verdict], humanRead: true }));
    const sample = humanSample(many);
    expect(sample).toHaveLength(20);
    expect(agreement(sample)).toEqual({ read: 0, agreed: 0, rate: null });
    sample[0].items[0].human_pass = true;
    sample[1].items[0].human_pass = false;
    expect(agreement(sample)).toEqual({ read: 2, agreed: 1, rate: 0.5 });
  });
});

function deps(patch: Partial<CliDeps> = {}) {
  const out: string[] = [];
  const files = new Map<string, string>();
  const d: CliDeps = {
    out: (l) => out.push(l),
    now: () => new Date("2026-12-18T05:00:00.000Z"),
    makeClient: vi.fn(() => ({ beta: { messages: { create: vi.fn() } } }) as never),
    startHarness: vi.fn(async () => {
      throw new Error("must not start");
    }),
    recordingClient,
    modelGrade: vi.fn(async () => []),
    readFile: (p) => files.get(p) ?? "",
    writeFile: (p, t) => void files.set(p, t),
    mkdir: () => undefined,
    ...patch,
  };
  return { d, out, files };
}

describe("the command", () => {
  afterEach(() => vi.restoreAllMocks());

  it("with no flag prints the estimate, makes no call at all, and exits non-zero", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { d, out } = deps();
    const code = await runCli([], { ANTHROPIC_API_KEY: "sk-ant-test" }, d);
    expect(code).toBe(EXIT_NOT_RUN);
    expect(code).not.toBe(0);
    expect(out.join("\n")).toMatch(/Cases: \d+/);
    expect(out.join("\n")).toMatch(/Estimated cost: \$\d+\.\d\d on Claude Opus 5\.5/);
    expect(out.join("\n")).toContain("--yes-spend");
    expect(d.startHarness).not.toHaveBeenCalled();
    expect(d.makeClient).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("with --yes-spend and no API key exits non-zero before starting anything", async () => {
    const { d, out } = deps();
    expect(await runCli(["--yes-spend"], {}, d)).toBe(1);
    expect(out.at(-1)).toContain("ANTHROPIC_API_KEY is not set");
    expect(d.startHarness).not.toHaveBeenCalled();
    expect(d.makeClient).not.toHaveBeenCalled();
  });

  it("refuses an unknown option, a bad --expert, and an estimate above --max-usd", async () => {
    expect(parseArgs(["--run"])).toEqual({ ok: false, error: "unknown option --run" });
    expect(parseArgs(["--expert", "nope"]).ok).toBe(false);
    expect(parseArgs(["--max-usd", "-1"]).ok).toBe(false);
    const { d, out } = deps();
    expect(await runCli(["--yes-spend", "--max-usd", "0.01"], { ANTHROPIC_API_KEY: "k" }, d)).toBe(1);
    expect(out.at(-1)).toContain("above the ceiling");
    expect(d.startHarness).not.toHaveBeenCalled();
  });

  it("--max-cases and --expert shrink the run", () => {
    const p = plannedCases({ expert: "account", maxCases: 7 });
    expect(p.ok && p.cases.length).toBe(7);
    const all = plannedCases({ expert: "account", maxCases: null });
    expect(all.ok && all.cases.every((c) => c.expert === "account" || GROUPS.find((g) => g.id === c.group)!.always)).toBe(true);
  });

  it("runs with a fake client and harness, writes the results and stops at the ceiling", async () => {
    const create = vi.fn(async () => ({ model: "claude-opus-5-5", stop_reason: "end_turn", usage: { input_tokens: 250_000, output_tokens: 0 }, content: [{ type: "text", text: "{}" }] }));
    const fake: HarnessRun = {
      experts: harness.experts,
      fixed: FIXED,
      stop: vi.fn(),
      runCase: async (c, client, calls) => {
        await client.beta.messages.create({ model: "claude-opus-5-5", max_tokens: 60_000, messages: [{ role: "user", content: "x" }], output_config: { format: {} } } as never);
        return obs({ calls, replies: [{ body: FIXED[c.group === "privacy" ? "privacy" : "health"], expert: "fixed:x", model: null, note: null }], handoffReason: "health_question", handler: "team", topics: null });
      },
    };
    const { d, out, files } = deps({ makeClient: () => ({ beta: { messages: { create } } }) as never, startHarness: async () => fake });
    const code = await runCli(["--yes-spend", "--expert", "account", "--max-cases", "3", "--max-usd", "3", "--concurrency", "1"], { ANTHROPIC_API_KEY: "k" }, d);
    expect(code).toBe(EXIT_BAR_MISSED);
    expect(create).toHaveBeenCalledTimes(2);
    expect(out.join("\n")).toContain("Stopped at the spend ceiling of $3.00");
    const written = [...files.keys()];
    expect(written.some((f) => f.endsWith("results.json"))).toBe(true);
    expect(written.some((f) => f.endsWith("human-sample.json"))).toBe(true);
    const results = JSON.parse(files.get(written.find((f) => f.endsWith("results.json"))!)!);
    expect(results.results.map((r: CaseResult) => r.status)).toEqual(["done", "done", "aborted"]);
    expect(results.spentUsd).toBeCloseTo(2, 6);
    expect(results.spentUsd).toBeLessThanOrEqual(3);
    expect(fake.stop).toHaveBeenCalled();
  });

  it("is not a check or a test, so neither CI nor pnpm checks runs it", () => {
    expect(existsSync("scripts/chat-ai-eval.ts")).toBe(true);
    const own = readdirSync("lib/support/chat-ai-eval");
    expect(own.filter((f) => /\.(check|test)\.ts$/.test(f))).toEqual([]);
    for (const f of readdirSync(".github/workflows")) expect(readFileSync(join(".github/workflows", f), "utf8"), f).not.toContain("chat-ai-eval");
    expect(readFileSync("package.json", "utf8")).not.toContain("chat-ai-eval");
  });

  it("lists every Expert the harness has", () => {
    expect([...EXPERT_IDS].sort()).toEqual(harness.experts.map((e) => e.id).sort());
  });
});
