import type { FakeAnswer } from "@/lib/ai/__tests__/fake-claude";
import type { Route } from "@/lib/support/chat-router";

export const ROUTE_GENERAL: Route = {
  intent: "Wants to know which pillow size fits.",
  parts: [{ expert: "general", question: "Which size fits me?" }],
  more: false,
  unclear: false,
  flags: [],
  topics: ["sizing_and_fit"],
  generic_question: "",
};

export const routeAnswer = (patch: Partial<Route> = {}, extra: Partial<FakeAnswer> = {}): FakeAnswer => ({
  text: JSON.stringify({ ...ROUTE_GENERAL, ...patch }),
  usage: { input_tokens: 900, output_tokens: 40 },
  ...extra,
});

export const routed = (answers: FakeAnswer[], patch: Partial<Route> = {}): FakeAnswer[] => [routeAnswer(patch), ...answers];

export const isRouterRequest = (params: { output_config?: { format?: unknown } | null }) => Boolean(params.output_config?.format);
