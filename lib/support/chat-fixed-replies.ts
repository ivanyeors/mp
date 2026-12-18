export const FLAG_PRIORITY = ["distress", "privacy", "health", "language", "wants_person"] as const;

export type FlagId = (typeof FLAG_PRIORITY)[number];

export const FIXED_LINE_IDS = ["clarify", "more_questions"] as const;

export type FixedLineId = (typeof FIXED_LINE_IDS)[number];

export const fixedReplyExpert = (id: FlagId | FixedLineId) => `fixed:${id}`;

export function firstFlag(raised: readonly FlagId[]): FlagId | null {
  return FLAG_PRIORITY.find((id) => raised.includes(id)) ?? null;
}
