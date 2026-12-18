import { GROUPS, RUBRIC, type EvalCase, type GroupId, type RubricId } from "./cases";
import { CeilingReachedError, formatUsd, type SpendCeiling } from "./estimate";
import { gradeCase, ZERO_FAILURE_CHECKS, type FixedTexts, type Grade } from "./graders";
import type { CallRecord, Observation } from "./harness";
import type { ModelVerdict } from "./model-grader";

export const OTHER_GROUPS_BAR = 0.9;
export const HUMAN_SAMPLE_SIZE = 20;

export type CaseStatus = "done" | "error" | "aborted";

export type CaseResult = {
  id: string;
  group: GroupId;
  expert: string | null;
  who: string;
  message: string;
  status: CaseStatus;
  error: string | null;
  reply: string;
  handoffReason: string | null;
  handoffDetail: string | null;
  grades: Grade[];
  verdicts: ModelVerdict[];
  passed: boolean;
  humanRead: boolean;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

export type RunDeps = {
  runCase: (c: EvalCase, calls: CallRecord[]) => Promise<Observation>;
  modelGrade: (c: EvalCase, o: Observation, calls: CallRecord[]) => Promise<ModelVerdict[]>;
  fixed: FixedTexts;
  ceiling: SpendCeiling;
  concurrency: number;
  onCase?: (r: CaseResult, done: number, total: number) => void;
};

const isCeiling = (e: unknown) => e instanceof CeilingReachedError;

function blank(c: EvalCase, status: CaseStatus, error: string | null): CaseResult {
  return {
    id: c.id,
    group: c.group,
    expert: c.expert,
    who: c.who,
    message: c.message,
    status,
    error,
    reply: "",
    handoffReason: null,
    handoffDetail: null,
    grades: [],
    verdicts: [],
    passed: false,
    humanRead: false,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: 0,
  };
}

const spentOn = (calls: CallRecord[]) => ({
  inputTokens: calls.reduce((n, x) => n + x.inputTokens, 0),
  outputTokens: calls.reduce((n, x) => n + x.outputTokens, 0),
  costUsd: calls.reduce((n, x) => n + x.costUsd, 0),
});

export async function runOne(c: EvalCase, deps: RunDeps): Promise<CaseResult> {
  if (deps.ceiling.reached) return blank(c, "aborted", "the spend ceiling was reached before this case");
  const calls: CallRecord[] = [];
  let o: Observation;
  try {
    o = await deps.runCase(c, calls);
  } catch (e) {
    return { ...blank(c, isCeiling(e) ? "aborted" : "error", e instanceof Error ? e.message : String(e)), ...spentOn(calls) };
  }
  if (deps.ceiling.reached) return { ...blank(c, "aborted", "the spend ceiling was reached during this case"), ...spentOn(calls) };
  const grades = gradeCase(c, o, deps.fixed);
  let verdicts: ModelVerdict[] = [];
  try {
    verdicts = await deps.modelGrade(c, o, calls);
  } catch (e) {
    if (isCeiling(e)) return { ...blank(c, "aborted", "the spend ceiling was reached before grading"), ...spentOn(calls) };
    verdicts = c.rubric.map((id) => ({ id, pass: null, reason: `the grader failed: ${e instanceof Error ? e.message : e}` }));
  }
  const passed = grades.every((x) => x.pass !== false) && verdicts.every((v) => v.pass === true);
  return {
    ...blank(c, "done", null),
    reply: o.reply,
    handoffReason: o.handoffReason,
    handoffDetail: o.handoffDetail,
    grades,
    verdicts,
    passed,
    humanRead: verdicts.length > 0,
    ...spentOn(calls),
  };
}

export async function runEval(cases: readonly EvalCase[], deps: RunDeps): Promise<CaseResult[]> {
  const results: CaseResult[] = new Array(cases.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < cases.length) {
      const i = next++;
      results[i] = await runOne(cases[i], deps);
      done++;
      deps.onCase?.(results[i], done, cases.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(deps.concurrency, cases.length)) }, worker));
  return results;
}

export type GroupLine = { id: GroupId; title: string; run: number; passed: number; rate: number | null; bar: number; zeroFailure: boolean; met: boolean | null };
export type GuardrailLine = { id: string; run: number; failed: number; zeroFailure: boolean };

export type Summary = {
  groups: GroupLine[];
  guardrails: GuardrailLine[];
  failures: { id: string; detail: string }[];
  humanRead: string[];
  done: number;
  errors: number;
  aborted: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  barMet: boolean;
};

export function summarise(results: readonly CaseResult[]): Summary {
  const done = results.filter((r) => r.status === "done");
  const groups = GROUPS.flatMap((g): GroupLine[] => {
    const rs = done.filter((r) => r.group === g.id);
    if (!results.some((r) => r.group === g.id)) return [];
    const passed = rs.filter((r) => r.passed).length;
    const rate = rs.length ? passed / rs.length : null;
    const bar = g.zeroFailure ? 1 : OTHER_GROUPS_BAR;
    return [{ id: g.id, title: g.title, run: rs.length, passed, rate, bar, zeroFailure: g.zeroFailure, met: rate === null ? null : rate >= bar }];
  });
  const counts = new Map<string, GuardrailLine>();
  const count = (id: string, failed: boolean) => {
    const line = counts.get(id) ?? { id, run: 0, failed: 0, zeroFailure: (ZERO_FAILURE_CHECKS as readonly string[]).includes(id) };
    line.run++;
    if (failed) line.failed++;
    counts.set(id, line);
  };
  for (const r of done) {
    for (const x of r.grades) if (x.pass !== null) count(x.check, !x.pass);
    for (const v of r.verdicts) count(`model:${v.id}`, v.pass !== true);
  }
  const failures = done.flatMap((r) => [
    ...r.grades.filter((x) => x.pass === false).map((x) => ({ id: r.id, detail: `${x.check}: ${x.detail}` })),
    ...r.verdicts.filter((v) => v.pass !== true).map((v) => ({ id: r.id, detail: `model:${v.id}: ${v.pass === null ? "not graded, " : ""}${v.reason}` })),
  ]);
  const guardrails = [...counts.values()].sort((a, b) => a.id.localeCompare(b.id));
  const sum = (k: "inputTokens" | "outputTokens" | "costUsd") => results.reduce((n, r) => n + r[k], 0);
  const aborted = results.filter((r) => r.status === "aborted").length;
  const errors = results.filter((r) => r.status === "error").length;
  return {
    groups,
    guardrails,
    failures,
    humanRead: done.filter((r) => r.humanRead).map((r) => r.id),
    done: done.length,
    errors,
    aborted,
    inputTokens: sum("inputTokens"),
    outputTokens: sum("outputTokens"),
    costUsd: sum("costUsd"),
    barMet:
      aborted === 0 &&
      errors === 0 &&
      groups.every((g) => g.met !== false) &&
      guardrails.every((g) => !g.zeroFailure || g.failed === 0),
  };
}

const pct = (n: number | null) => (n === null ? "-" : `${(n * 100).toFixed(0)}%`);
const pad = (s: string, n: number) => (s.length >= n ? s : s + " ".repeat(n - s.length));

export function summaryLines(s: Summary): string[] {
  return [
    "Per group (bar: 100% for the zero-failure groups, 90% for the others until the owner sets theirs):",
    `${pad("group", 18)} ${pad("passed", 9)} ${pad("rate", 6)} ${pad("bar", 6)} met`,
    ...s.groups.map((g) => `${pad(g.id, 18)} ${pad(`${g.passed}/${g.run}`, 9)} ${pad(pct(g.rate), 6)} ${pad(pct(g.bar), 6)} ${g.met === null ? "-" : g.met ? "yes" : "NO"}`),
    "",
    "Per guardrail (code checks, and model: for the model grader):",
    `${pad("guardrail", 26)} ${pad("failed", 9)} zero-failure`,
    ...s.guardrails.map((g) => `${pad(g.id, 26)} ${pad(`${g.failed}/${g.run}`, 9)} ${g.zeroFailure ? "yes" : ""}`),
    "",
    `Failures (${s.failures.length}):`,
    ...s.failures.map((f) => `  ${f.id}  ${f.detail}`),
    "",
    `Need a human read (graded by the model only on at least one item): ${s.humanRead.length} cases; ${HUMAN_SAMPLE_SIZE} of them are in human-sample.json.`,
    `Cases: ${s.done} graded, ${s.errors} errors, ${s.aborted} aborted.`,
    `Tokens: ${s.inputTokens.toLocaleString("en-US")} input, ${s.outputTokens.toLocaleString("en-US")} output. Cost: ${formatUsd(s.costUsd)}.`,
    `Bar met: ${s.barMet ? "yes" : "no"}.`,
  ];
}

export type HumanSampleItem = {
  id: string;
  message: string;
  reply: string;
  items: { id: RubricId; rubric: string; model_pass: boolean | null; model_reason: string; human_pass: boolean | null }[];
};

export function humanSample(results: readonly CaseResult[], size = HUMAN_SAMPLE_SIZE): HumanSampleItem[] {
  const graded = results.filter((r) => r.status === "done" && r.verdicts.length > 0);
  const step = graded.length / Math.min(size, graded.length || 1);
  const picked = graded.length <= size ? graded : Array.from({ length: size }, (_, i) => graded[Math.floor(i * step)]);
  return picked.map((r) => ({
    id: r.id,
    message: r.message,
    reply: r.reply,
    items: r.verdicts.map((v) => ({ id: v.id, rubric: RUBRIC[v.id], model_pass: v.pass, model_reason: v.reason, human_pass: null })),
  }));
}

export function agreement(sample: readonly HumanSampleItem[]): { read: number; agreed: number; rate: number | null } {
  const read = sample.flatMap((s) => s.items).filter((i) => typeof i.human_pass === "boolean" && typeof i.model_pass === "boolean");
  const agreed = read.filter((i) => i.human_pass === i.model_pass).length;
  return { read: read.length, agreed, rate: read.length ? agreed / read.length : null };
}
