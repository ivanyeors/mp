export const FLAG_PRIORITY = ["distress", "privacy", "health", "language", "wants_person"] as const;

export const FIXED_REPLIES = {
  order_check:
    "I can't see an order under this email here. It may be under a different email, or from before our new website. I've asked the team to check.",
} as const;

export type FixedReplyId = keyof typeof FIXED_REPLIES;

export type FlagId = (typeof FLAG_PRIORITY)[number];

export const FIXED_LINE_IDS = ["clarify", "more_questions"] as const;

export type FixedLineId = (typeof FIXED_LINE_IDS)[number];

export const fixedReplyExpert = (id: FlagId | FixedLineId | FixedReplyId) => `fixed:${id}`;

export function firstFlag(raised: readonly FlagId[]): FlagId | null {
  return FLAG_PRIORITY.find((id) => raised.includes(id)) ?? null;
}
