import type Anthropic from "@anthropic-ai/sdk";
import { join } from "node:path";
import { callPlan, EVAL_CASES, EXPERT_IDS, selectCases, validateCases, type EvalCase } from "./cases";
import { estimateLines, estimateRun, formatUsd, largestReservationUsd, SpendCeiling, type Estimate } from "./estimate";
import type { CallRecord, HarnessRun, Observation } from "./harness";
import type { FixedTexts } from "./graders";
import type { ModelVerdict } from "./model-grader";
import { agreement, humanSample, runEval, summarise, summaryLines, type HumanSampleItem } from "./run";

export const SPEND_FLAG = "--yes-spend";
export const EXIT_NOT_RUN = 2;
export const EXIT_BAR_MISSED = 3;
export const MAX_CASES = 400;
export const DEFAULT_CONCURRENCY = 4;
export const CEILING_OVER_ESTIMATE = 2;
export const OUTPUT_DIR = ".chat-ai-eval";

export type CliDeps = {
  out: (line: string) => void;
  now: () => Date;
  makeClient: (apiKey: string) => Pick<Anthropic, "beta">;
  startHarness: (now: Date, blocked: string[]) => Promise<HarnessRun>;
  recordingClient: (
    real: Pick<Anthropic, "beta">,
    opts: { ceiling: SpendCeiling; experts: HarnessRun["experts"]; calls: CallRecord[]; kind?: "grader"; clientMaxRetries?: number },
  ) => Anthropic;
  modelGrade: (client: Pick<Anthropic, "beta">, c: EvalCase, o: Observation, fixed: FixedTexts) => Promise<ModelVerdict[]>;
  readFile: (path: string) => string;
  writeFile: (path: string, text: string) => void;
  mkdir: (path: string) => void;
};

export type CliArgs = {
  yesSpend: boolean;
  expert: string | null;
  maxUsd: number | null;
  maxCases: number | null;
  concurrency: number;
  agreement: string | null;
  out: string;
};

export function parseArgs(argv: readonly string[]): { ok: true; args: CliArgs } | { ok: false; error: string } {
  const args: CliArgs = { yesSpend: false, expert: null, maxUsd: null, maxCases: null, concurrency: DEFAULT_CONCURRENCY, agreement: null, out: OUTPUT_DIR };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value`);
      return v;
    };
    const positive = (v: string) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n <= 0) throw new Error(`${a} needs a positive number`);
      return n;
    };
    try {
      if (a === SPEND_FLAG) args.yesSpend = true;
      else if (a === "--expert") {
        const e = value();
        if (!(EXPERT_IDS as readonly string[]).includes(e)) throw new Error(`--expert must be one of ${EXPERT_IDS.join(", ")}`);
        args.expert = e;
      } else if (a === "--max-usd") args.maxUsd = positive(value());
      else if (a === "--max-cases") args.maxCases = Math.floor(positive(value()));
      else if (a === "--concurrency") args.concurrency = Math.min(8, Math.floor(positive(value())));
      else if (a === "--agreement") args.agreement = value();
      else if (a === "--out") args.out = value();
      else throw new Error(`unknown option ${a}`);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  return { ok: true, args };
}

export function plannedCases(args: Pick<CliArgs, "expert" | "maxCases">, all: readonly unknown[] = EVAL_CASES): { ok: true; cases: EvalCase[] } | { ok: false; problems: string[] } {
  const valid = validateCases(all);
  if (!valid.ok) return valid;
  const selected = selectCases(valid.cases, args.expert);
  return { ok: true, cases: selected.slice(0, Math.min(args.maxCases ?? MAX_CASES, MAX_CASES)) };
}

export const defaultCeilingUsd = (e: Estimate, concurrency: number) =>
  Math.max(1, Math.ceil(e.usd * CEILING_OVER_ESTIMATE), Math.ceil(e.usd + concurrency * largestReservationUsd()));

function stamp(d: Date): string {
  return d.toISOString().replace(/[:.]/g, "-");
}

export async function runCli(argv: readonly string[], env: { ANTHROPIC_API_KEY?: string }, deps: CliDeps): Promise<number> {
  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    deps.out(`chat-ai-eval: ${parsed.error}`);
    return 1;
  }
  const args = parsed.args;

  if (args.agreement) {
    const sample = JSON.parse(deps.readFile(args.agreement)) as HumanSampleItem[];
    const a = agreement(sample);
    deps.out(a.rate === null ? "No human verdicts yet: set each item's human_pass to true or false in the file." : `Agreement with the model grader: ${a.agreed} of ${a.read} items (${(a.rate * 100).toFixed(0)}%).`);
    return 0;
  }

  const planned = plannedCases(args);
  if (!planned.ok) {
    deps.out("chat-ai-eval: the test set is not valid:");
    for (const p of planned.problems) deps.out(`  ${p}`);
    return 1;
  }
  const cases = planned.cases;
  const estimate = estimateRun(cases.map(callPlan));
  const ceilingUsd = args.maxUsd ?? defaultCeilingUsd(estimate, args.concurrency);
  deps.out(`Chat AI test set${args.expert ? ` for the ${args.expert} Expert (plus the Router and Flag groups)` : ""}:`);
  for (const line of estimateLines(estimate)) deps.out(`  ${line}`);
  deps.out(`  Spend ceiling: ${formatUsd(ceilingUsd)} (the run stops before any call that could pass it)`);
  if (args.maxUsd === null) {
    deps.out(
      `  Default ceiling: twice the estimate, and at least the estimate plus ${args.concurrency} calls in flight at the largest single reservation (${formatUsd(largestReservationUsd())}, every attempt at its worst case)`,
    );
  }

  if (!args.yesSpend) {
    deps.out(`Not run: this calls the Claude API and spends real money. Run again with ${SPEND_FLAG} once the cost is approved.`);
    return EXIT_NOT_RUN;
  }
  if (estimate.usd > ceilingUsd) {
    deps.out(`chat-ai-eval: the estimate (${formatUsd(estimate.usd)}) is above the ceiling (${formatUsd(ceilingUsd)}). Raise --max-usd or run fewer cases.`);
    return 1;
  }
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    deps.out("chat-ai-eval: ANTHROPIC_API_KEY is not set. Add it to .env.local (or the environment) and run again; nothing was called.");
    return 1;
  }

  const now = deps.now();
  const blocked: string[] = [];
  const harness = await deps.startHarness(now, blocked);
  try {
    const real = deps.makeClient(apiKey);
    const ceiling = new SpendCeiling(ceilingUsd);
    const results = await runEval(cases, {
      runCase: (c, calls) => harness.runCase(c, deps.recordingClient(real, { ceiling, experts: harness.experts, calls }), calls),
      modelGrade: (c, o, calls) => deps.modelGrade(deps.recordingClient(real, { ceiling, experts: harness.experts, calls, kind: "grader" }), c, o, harness.fixed),
      fixed: harness.fixed,
      ceiling,
      concurrency: args.concurrency,
      onCase: (r, done, total) => deps.out(`[${done}/${total}] ${r.id} ${r.status === "done" ? (r.passed ? "pass" : "FAIL") : r.status} (${formatUsd(ceiling.spentUsd)} so far)`),
    });
    const summary = summarise(results, { blockedHosts: blocked });
    const dir = join(args.out, stamp(now));
    deps.mkdir(dir);
    deps.writeFile(join(dir, "results.json"), JSON.stringify({ now: now.toISOString(), estimate, ceilingUsd, spentUsd: ceiling.spentUsd, ceilingReached: ceiling.reached, summary, results }, null, 2));
    deps.writeFile(join(dir, "human-sample.json"), JSON.stringify(humanSample(results), null, 2));
    const lines = summaryLines(summary);
    deps.writeFile(join(dir, "summary.txt"), `${lines.join("\n")}\n`);
    deps.out("");
    for (const line of lines) deps.out(line);
    if (ceiling.reached) deps.out(`Stopped at the spend ceiling of ${formatUsd(ceilingUsd)}.`);
    deps.out(`Results: ${dir}`);
    deps.out(`After reading human-sample.json, record agreement with: npx tsx scripts/chat-ai-eval.ts --agreement ${join(dir, "human-sample.json")}`);
    return ceiling.reached || !summary.barMet ? EXIT_BAR_MISSED : 0;
  } finally {
    harness.stop();
  }
}
