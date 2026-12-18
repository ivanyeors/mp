import Anthropic from "@anthropic-ai/sdk";
import { SERVER_SIDE_FALLBACK_BETA } from "@/lib/ai/claude";
import type { ChatHarness } from "./chat-experts";

export const COMPOSER_MAX_TOKENS = 1500;
export const COMPOSER_TIMEOUT_MS = 10_000;
export const COMPOSER_FALLBACK_NOTE = "composer_fallback";

type Harness = Extract<ChatHarness, { ok: true }>;

export type ComposerUsage = { input: number; output: number };

export type ComposeResult =
  | { ok: true; text: string; model: string; usage: ComposerUsage }
  | { ok: false; detail: "composer_error" | "composer_timeout" | "composer_deadline" | "composer_stop"; usage: ComposerUsage | null };

type Usage = { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };

const usageOf = (u: Usage): ComposerUsage => ({
  input: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
  output: u.output_tokens,
});

const inBlock = (text: string) => text.replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function composerUserText(input: { message: string; intent: string; answers: readonly [string, string] }): string {
  return [
    `<customer_message>\n${inBlock(input.message)}\n</customer_message>`,
    `<intent>\n${inBlock(input.intent)}\n</intent>`,
    `<answer_1>\n${inBlock(input.answers[0])}\n</answer_1>`,
    `<answer_2>\n${inBlock(input.answers[1])}\n</answer_2>`,
  ].join("\n\n");
}

export async function composeReply(input: {
  client: Anthropic;
  harness: Harness;
  message: string;
  intent: string;
  answers: readonly [string, string];
  signal: AbortSignal;
}): Promise<ComposeResult> {
  let response: Awaited<ReturnType<Anthropic["beta"]["messages"]["create"]>>;
  try {
    response = await input.client.beta.messages.create(
      {
        model: input.harness.composer.model,
        max_tokens: COMPOSER_MAX_TOKENS,
        betas: [SERVER_SIDE_FALLBACK_BETA],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: [{ type: "text", text: input.harness.composer.system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: composerUserText(input) }],
        stream: false,
      },
      { timeout: COMPOSER_TIMEOUT_MS, maxRetries: 0, signal: input.signal },
    );
  } catch (err) {
    console.error("[support/chat-composer] the Composer call failed:", err instanceof Error ? err.message : err);
    const detail = input.signal.aborted ? "composer_deadline" : err instanceof Anthropic.APIConnectionTimeoutError ? "composer_timeout" : "composer_error";
    return { ok: false, detail, usage: null };
  }
  const usage = usageOf(response.usage as Usage);
  const toolUse = response.content.some((b) => b.type === "tool_use");
  if (response.stop_reason !== "end_turn" || toolUse) return { ok: false, detail: "composer_stop", usage };
  const text = response.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
  return { ok: true, text, model: response.model, usage };
}
