// ponytail: only the health and order_check replies are sent before slice 12; slice 12 moves this to company/chat/flags.md with the other Flags.
export const FIXED_REPLIES = {
  health:
    "I'm an AI assistant, so I can't advise on anything to do with your health. I've asked our team to join. They can help you with size and fit, and for a medical concern your doctor is the right person to ask.",
  order_check:
    "I can't see an order under this email here. It may be under a different email, or from before our new website. I've asked the team to check.",
} as const;

export type FixedReplyId = keyof typeof FIXED_REPLIES;

export const fixedReplyExpert = (id: FixedReplyId) => `fixed:${id}`;
