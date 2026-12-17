// ponytail: only the health reply is sent in slice 06; slice 12 moves this to company/chat/flags.md with the other Flags.
export const FIXED_REPLIES = {
  health:
    "I'm an AI assistant, so I can't advise on anything to do with your health. I've asked our team to join. They can help you with size and fit, and for a medical concern your doctor is the right person to ask.",
} as const;

export type FixedReplyId = keyof typeof FIXED_REPLIES;

export const fixedReplyExpert = (id: FixedReplyId) => `fixed:${id}`;
