import type Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlockParam, BetaMessage, BetaMessageParam, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { stoppedCleanly } from "./chat-checker";
import type { ChatLookups, MyOrders } from "./chat-lookups";

export const AI_MAX_CALLS_PER_REPLY = 3;

type Usage = { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };

export type ToolLoopResult =
  | {
      ok: true;
      response: BetaMessage;
      calls: number;
      inputTokens: number;
      outputTokens: number;
      toolResults: string[];
      orders: MyOrders[];
    }
  | { ok: false; detail: "deadline" | "model_error" | "tool_rounds" };

const inputTokens = (u: Usage) => u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);

export async function runToolLoop(input: {
  client: Anthropic;
  request: Omit<MessageCreateParamsNonStreaming, "messages">;
  messages: BetaMessageParam[];
  lookups: ChatLookups;
  stopTools: readonly string[];
  options: { timeout: number; maxRetries: number; signal: AbortSignal };
}): Promise<ToolLoopResult> {
  const offered = (input.request.tools ?? []).flatMap((t) => ("name" in t ? [t.name] : []));
  let messages = input.messages;
  const toolResults: string[] = [];
  const orders: MyOrders[] = [];
  let inTokens = 0;
  let outTokens = 0;
  for (let call = 1; ; call++) {
    let response: BetaMessage;
    try {
      response = await input.client.beta.messages.create({ ...input.request, messages }, input.options);
    } catch (err) {
      console.error("[support/chat-ai] the model call failed:", err instanceof Error ? err.message : err);
      return { ok: false, detail: input.options.signal.aborted ? "deadline" : "model_error" };
    }
    const usage = response.usage as Usage;
    inTokens += inputTokens(usage);
    outTokens += usage.output_tokens;
    const uses = response.content.flatMap((b) => (b.type === "tool_use" ? [b] : []));
    const finished =
      uses.length === 0 ||
      uses.some((u) => input.stopTools.includes(u.name)) ||
      !stoppedCleanly({ stopReason: response.stop_reason, toolCalls: uses.map((u) => u.name), offeredTools: offered });
    if (finished) return { ok: true, response, calls: call, inputTokens: inTokens, outputTokens: outTokens, toolResults, orders };
    if (call >= AI_MAX_CALLS_PER_REPLY) return { ok: false, detail: "tool_rounds" };
    const runs = await Promise.all(uses.map((u) => input.lookups.run({ id: u.id, name: u.name, input: u.input })));
    if (input.options.signal.aborted) return { ok: false, detail: "deadline" };
    for (const r of runs) {
      if (r.json) toolResults.push(r.json);
      if (r.orders) orders.push(r.orders);
    }
    messages = [
      ...messages,
      { role: "assistant", content: response.content as BetaContentBlockParam[] },
      { role: "user", content: runs.map((r) => r.toolResult) },
    ];
  }
}
