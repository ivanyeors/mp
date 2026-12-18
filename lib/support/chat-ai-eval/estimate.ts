import { aiModel, DEFAULT_AI_MODEL_ID, tokenCostUsd, type AiModel } from "@/lib/ai/models";

export const EVAL_MODEL: AiModel = aiModel(DEFAULT_AI_MODEL_ID)!;
export const CACHE_WRITE_MULTIPLIER = 1.25;
export const CACHE_READ_PER_MILLION_USD = 0.2;
export const CHARS_PER_TOKEN_AT_MOST = 2;

export type CallKind = "router" | "expert" | "composer" | "grader";

// ponytail: per-call averages guessed from the prompt sizes before any paid run (the Chat knowledge is about 18,000 characters, thinking at effort low included in output). Upgrade: replace them with the averages the first results file reports.
export const AVERAGE_TOKENS: Record<CallKind, { input: number; output: number }> = {
  router: { input: 3_000, output: 400 },
  expert: { input: 8_000, output: 700 },
  composer: { input: 1_500, output: 400 },
  grader: { input: 4_000, output: 500 },
};

export type CallPlan = Record<CallKind, number>;

export type Estimate = {
  cases: number;
  calls: CallPlan;
  callsPerCase: number;
  inputTokens: number;
  outputTokens: number;
  usd: number;
};

export function estimateRun(plans: readonly CallPlan[], model: AiModel = EVAL_MODEL): Estimate {
  const calls: CallPlan = { router: 0, expert: 0, composer: 0, grader: 0 };
  for (const p of plans) for (const k of Object.keys(calls) as CallKind[]) calls[k] += p[k];
  const kinds = Object.keys(calls) as CallKind[];
  const inputTokens = kinds.reduce((n, k) => n + calls[k] * AVERAGE_TOKENS[k].input, 0);
  const outputTokens = kinds.reduce((n, k) => n + calls[k] * AVERAGE_TOKENS[k].output, 0);
  const total = kinds.reduce((n, k) => n + calls[k], 0);
  return {
    cases: plans.length,
    calls,
    callsPerCase: plans.length ? total / plans.length : 0,
    inputTokens,
    outputTokens,
    usd: tokenCostUsd(model, inputTokens, outputTokens),
  };
}

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

export function callCostUsd(u: Usage, model: AiModel = EVAL_MODEL): number {
  const write = (u.cache_creation_input_tokens ?? 0) * model.inputPerMillionUsd * CACHE_WRITE_MULTIPLIER;
  const read = (u.cache_read_input_tokens ?? 0) * CACHE_READ_PER_MILLION_USD;
  return tokenCostUsd(model, u.input_tokens, u.output_tokens) + (write + read) / 1_000_000;
}

export function worstCaseCallUsd(body: { max_tokens: number }, model: AiModel = EVAL_MODEL): number {
  const input = Math.ceil(JSON.stringify(body).length / CHARS_PER_TOKEN_AT_MOST);
  return (input * model.inputPerMillionUsd * CACHE_WRITE_MULTIPLIER + body.max_tokens * model.outputPerMillionUsd) / 1_000_000;
}

export class CeilingReachedError extends Error {}

export class SpendCeiling {
  spentUsd = 0;
  private held = 0;
  reached = false;

  constructor(readonly maxUsd: number) {}

  reserve(worstUsd: number): number {
    if (this.reached || this.spentUsd + this.held + worstUsd > this.maxUsd) {
      this.reached = true;
      throw new CeilingReachedError(`the spend ceiling of $${this.maxUsd.toFixed(2)} would be passed (spent $${this.spentUsd.toFixed(4)})`);
    }
    this.held += worstUsd;
    return worstUsd;
  }

  settle(reservation: number, actualUsd: number): void {
    this.held -= reservation;
    this.spentUsd += actualUsd;
  }
}

export const formatUsd = (usd: number) => `$${usd.toFixed(2)}`;

export function estimateLines(e: Estimate, model: AiModel = EVAL_MODEL): string[] {
  const k = (n: number) => n.toLocaleString("en-US");
  return [
    `Cases: ${e.cases}`,
    `Model calls: ${k(e.calls.router)} Router, ${k(e.calls.expert)} Expert, ${k(e.calls.composer)} Composer, ${k(e.calls.grader)} grader (${e.callsPerCase.toFixed(1)} per case)`,
    `Estimated tokens: ${k(e.inputTokens)} input, ${k(e.outputTokens)} output`,
    `Estimated cost: ${formatUsd(e.usd)} on ${model.label} at $${model.inputPerMillionUsd} / $${model.outputPerMillionUsd} per million input / output tokens (no cache hits assumed)`,
  ];
}
