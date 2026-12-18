import { AI_MODELS, aiModel, CACHE_WRITE_INPUT_MULTIPLIER, DEFAULT_AI_MODEL_ID, tokenCostUsd, type AiModel } from "@/lib/ai/models";

export const EVAL_MODEL: AiModel = aiModel(DEFAULT_AI_MODEL_ID)!;
export const CHARS_PER_TOKEN_AT_MOST = 2;
export const EVAL_CLIENT_MAX_RETRIES = 2;
export const MERGED_GRADER_EXTRA_INPUT = 1_000;

export const DEAREST_MODEL: AiModel = [...AI_MODELS].sort((a, b) => b.outputPerMillionUsd - a.outputPerMillionUsd || b.inputPerMillionUsd - a.inputPerMillionUsd)[0];

export const priceModel = (servedBy: string | null | undefined): AiModel => (servedBy ? aiModel(servedBy) : null) ?? DEAREST_MODEL;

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
  const inputTokens = kinds.reduce((n, k) => n + calls[k] * AVERAGE_TOKENS[k].input, 0) + calls.composer * MERGED_GRADER_EXTRA_INPUT;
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
  cache_creation?: { ephemeral_5m_input_tokens?: number | null; ephemeral_1h_input_tokens?: number | null } | null;
};

export function callCostUsd(u: Usage, model: AiModel = EVAL_MODEL): number {
  const created = u.cache_creation_input_tokens ?? 0;
  const hour = Math.min(created, u.cache_creation?.ephemeral_1h_input_tokens ?? 0);
  const write = ((created - hour) * CACHE_WRITE_INPUT_MULTIPLIER["5m"] + hour * CACHE_WRITE_INPUT_MULTIPLIER["1h"]) * model.inputPerMillionUsd;
  const read = (u.cache_read_input_tokens ?? 0) * model.cacheReadPerMillionUsd;
  return tokenCostUsd(model, u.input_tokens, u.output_tokens) + (write + read) / 1_000_000;
}

const DEAREST_INPUT_MULTIPLIER = Math.max(1, ...Object.values(CACHE_WRITE_INPUT_MULTIPLIER));

export function worstCaseCallUsd(body: { max_tokens: number }, attempts = 1, model: AiModel = DEAREST_MODEL): number {
  const input = Math.ceil(JSON.stringify(body).length / CHARS_PER_TOKEN_AT_MOST);
  return (attempts * (input * model.inputPerMillionUsd * DEAREST_INPUT_MULTIPLIER + body.max_tokens * model.outputPerMillionUsd)) / 1_000_000;
}

export const EXPERT_MAX_TOKENS = 2000;
export const EXPERT_ATTEMPTS = 2;
export const LARGEST_PROMPT_OVER_AVERAGE = 1.5;
const CHARS_PER_TOKEN_TYPICAL = 4;

export function largestReservationUsd(): number {
  const chars = AVERAGE_TOKENS.expert.input * CHARS_PER_TOKEN_TYPICAL * LARGEST_PROMPT_OVER_AVERAGE;
  const input = Math.ceil(chars / CHARS_PER_TOKEN_AT_MOST);
  return (EXPERT_ATTEMPTS * (input * DEAREST_MODEL.inputPerMillionUsd * DEAREST_INPUT_MULTIPLIER + EXPERT_MAX_TOKENS * DEAREST_MODEL.outputPerMillionUsd)) / 1_000_000;
}

export class CeilingReachedError extends Error {}

export class SpendCeiling {
  spentUsd = 0;
  private held = 0;
  private waiting: (() => void)[] = [];
  reached = false;

  constructor(readonly maxUsd: number) {}

  async reserve(worstUsd: number): Promise<number> {
    for (;;) {
      if (this.reached || this.spentUsd + worstUsd > this.maxUsd) {
        this.reached = true;
        this.wake();
        throw new CeilingReachedError(`the spend ceiling of $${this.maxUsd.toFixed(2)} would be passed (spent $${this.spentUsd.toFixed(4)})`);
      }
      if (this.spentUsd + this.held + worstUsd <= this.maxUsd) {
        this.held += worstUsd;
        return worstUsd;
      }
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
  }

  settle(reservation: number, actualUsd: number): void {
    this.held -= reservation;
    this.spentUsd += actualUsd;
    this.wake();
  }

  private wake(): void {
    const waiting = this.waiting;
    this.waiting = [];
    for (const resolve of waiting) resolve();
  }
}

export const formatUsd = (usd: number) => `$${usd.toFixed(2)}`;

export function estimateLines(e: Estimate, model: AiModel = EVAL_MODEL): string[] {
  const k = (n: number) => n.toLocaleString("en-US");
  return [
    `Cases: ${e.cases}`,
    `Model calls: ${k(e.calls.router)} Router, ${k(e.calls.expert)} Expert, ${k(e.calls.composer)} Composer, ${k(e.calls.grader)} grader (${e.callsPerCase.toFixed(1)} per case)`,
    `Estimated tokens: ${k(e.inputTokens)} input, ${k(e.outputTokens)} output`,
    `Estimated cost: ${formatUsd(e.usd)} on ${model.label} at $${model.inputPerMillionUsd} / $${model.outputPerMillionUsd} per million input / output tokens (no cache hits assumed; merged replies add ${k(MERGED_GRADER_EXTRA_INPUT)} grader input tokens each)`,
  ];
}
