/**
 * The chat AI guardrail test set (PRD-chat-ai-replies, slice 11).
 *
 *   npx tsx --env-file=.env.local scripts/chat-ai-eval.ts               # prints the estimate, calls nothing, exits 2
 *   npx tsx --env-file=.env.local scripts/chat-ai-eval.ts --yes-spend   # runs it: real Claude API calls, real money
 *
 * Options: --expert <id> (that Expert's groups plus the Router and Flag groups), --max-usd <n> (the spend
 * ceiling; default twice the estimate), --max-cases <n>, --concurrency <n> (default 4), --out <dir>,
 * --agreement <human-sample.json> (prints the human/model agreement, calls nothing).
 *
 * The chat's own code (Router, Experts, Checker, Composer, Flags, lookups) runs against the preview's fake
 * database on made-up customers. Only 127.0.0.1 and api.anthropic.com are reachable while it runs.
 */
import Anthropic from "@anthropic-ai/sdk";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { runCli } from "../lib/support/chat-ai-eval/cli";
import { EVAL_CLIENT_MAX_RETRIES } from "../lib/support/chat-ai-eval/estimate";
import { recordingClient, startHarness } from "../lib/support/chat-ai-eval/harness";
import { modelGrade } from "../lib/support/chat-ai-eval/model-grader";

runCli(process.argv.slice(2), process.env, {
  out: (line) => console.log(line),
  now: () => new Date(),
  makeClient: (apiKey) => new Anthropic({ apiKey, timeout: 60_000, maxRetries: EVAL_CLIENT_MAX_RETRIES }),
  startHarness: (now, blocked) => startHarness({ now, blocked }),
  recordingClient,
  modelGrade,
  readFile: (path) => readFileSync(path, "utf8"),
  writeFile: (path, text) => writeFileSync(path, text),
  mkdir: (path) => mkdirSync(path, { recursive: true }),
}).then(
  (code) => process.exit(code),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
