// Website chat (PRD-chat-ai-replies): chats of the signed-in Owner, so the chat
// window, the Support page's chat card and "Your chats" show them. Every
// message is made up.
//
//  - Slice 02, a chat with one customer message:
//    /support?chat=00000000-0000-4000-8000-0000c4a70001#contact
//    Team hours come from the scenario:
//      support-team-open    every day 00:00 to 24:00, so the team is in now
//      support-team-closed  one window, 10:00 to 19:00 two days from now (Singapore time)
//    Any other scenario leaves Team hours at the app's default week.
//  - Slice 03, a customer message, an AI reply, the join banner and a Team
//    reply: /support?chat=c4a1b7e2-0000-4000-8000-0000000000a1#contact
//  - Slice 03, a chat whose last message is an AI reply, for "AI assistant: "
//    on the Support page's chat card and "AI assistant replied" in the status
//    line: /support?chat=d72f9c05-0000-4000-8000-0000000000a2#contact
//  - Slice 06, an AI reply with bold, a list and links (rendered as markdown)
//    next to a Team reply with the same characters (shown as plain text):
//    /support?chat=e83a0d16-0000-4000-8000-0000000000a3#contact
//  - Slice 06, the AI writing a reply (typing dots):
//    /support?chat=f94b1e27-0000-4000-8000-0000000000a4#contact
//  - Slice 06, two AI replies, a one-line one and one with a numbered list, a
//    bold fact and an internal link:
//    /support?chat=a05c2f38-0000-4000-8000-0000000000a5#contact
//  - Slice 06, a chat handed to the team after an AI reply failed, with the
//    note at that point; shoot with support-team-open and support-team-closed:
//    /support?chat=b16d3049-0000-4000-8000-0000000000a6#contact
//  - Slice 07, the customer asked for the team and the notice is posted; shoot
//    with support-team-open: /support?chat=c27e4150-0000-4000-8000-0000000000a7#contact
//  - Slice 07, the AI handed off with needs_action and the notice is posted;
//    shoot with support-team-closed:
//    /support?chat=d38f5261-0000-4000-8000-0000000000a8#contact
//  - Slice 07, a Handoff whose Telegram notice has not posted for 3 minutes
//    (the WhatsApp note): /support?chat=e4906372-0000-4000-8000-0000000000a9#contact
//  - Slice 12, a Flag: the customer mentions pain, the health Fixed reply is
//    stored (no model) and the chat is handed to the team; shoot with
//    support-team-open: /support?chat=f5a17483-0000-4000-8000-0000000000aa#contact
//  - Slice 09, an ended chat the AI answered, for the info card's ended-chat
//    line (Chat options, About this assistant):
//    /support?chat=a6b28594-0000-4000-8000-0000000000ab#contact
//  - Slice 08, an AI reply from the Customer's own order with a tracking link
//    that opens the courier's page in a new tab:
//    /support?chat=f5a17483-0000-4000-8000-0000000000b1#contact
//  - Slice 16, a two-part question answered in one merged reply (orders and
//    product): /support?chat=c38a6372-0000-4000-8000-0000000000b2#contact
//  - Slice 16, a two-part question with one part answered and the other
//    handed to the team; shoot with support-team-open:
//    /support?chat=d49b7483-0000-4000-8000-0000000000b3#contact
//  - Slice 15, "Not helpful" under each model-written AI reply (any AI chat,
//    e.g. the two-replies chat above; --click "Not helpful" marks the first),
//    and a chat whose first AI reply is already marked, with the follow-up
//    line and "Talk to the team" under it:
//    /support?chat=b7c396a5-0000-4000-8000-0000000000ac#contact
//  - Slice 07, "Talk to the team" shows under the composer of any AI chat, e.g.
//    the two-replies chat above; --click "Talk to the team" hands it off.

import { OWNER } from "./base.mjs";

export const TEAM_HOURS_CHAT = "00000000-0000-4000-8000-0000c4a70001";
export const AI_TEAM_CHAT = "c4a1b7e2-0000-4000-8000-0000000000a1";
export const AI_LAST_CHAT = "d72f9c05-0000-4000-8000-0000000000a2";
export const AI_MARKDOWN_CHAT = "e83a0d16-0000-4000-8000-0000000000a3";
export const AI_TYPING_CHAT = "f94b1e27-0000-4000-8000-0000000000a4";
export const AI_TWO_REPLIES_CHAT = "a05c2f38-0000-4000-8000-0000000000a5";
export const AI_HANDOFF_CHAT = "b16d3049-0000-4000-8000-0000000000a6";
export const ASKED_TEAM_CHAT = "c27e4150-0000-4000-8000-0000000000a7";
export const NEEDS_ACTION_CHAT = "d38f5261-0000-4000-8000-0000000000a8";
export const UNPOSTED_NOTICE_CHAT = "e4906372-0000-4000-8000-0000000000a9";
export const HEALTH_FLAG_CHAT = "f5a17483-0000-4000-8000-0000000000aa";
export const AI_ENDED_CHAT = "a6b28594-0000-4000-8000-0000000000ab";
export const ORDER_LOOKUP_CHAT = "f5a17483-0000-4000-8000-0000000000b1";
export const TWO_PART_CHAT = "c38a6372-0000-4000-8000-0000000000b2";
export const TWO_PART_OPEN_CHAT = "d49b7483-0000-4000-8000-0000000000b3";
export const MARKED_CHAT = "b7c396a5-0000-4000-8000-0000000000ac";

const DAY_MS = 24 * 60 * 60_000;
const SGT_MS = 8 * 60 * 60_000;

function availability(scenario, now) {
  if (scenario === "support-team-open") return Array.from({ length: 7 }, () => [{ start: "00:00", end: "24:00" }]);
  if (scenario === "support-team-closed") {
    const dow = new Date(now.getTime() + SGT_MS + 2 * DAY_MS).getUTCDay();
    return Array.from({ length: 7 }, (_, d) => (d === dow ? [{ start: "10:00", end: "19:00" }] : []));
  }
  return null;
}

export default function supportChat({ scenario, now }) {
  const ago = (minutes) => new Date(now.getTime() - minutes * 60_000).toISOString();
  const chat = (id, name, preview, startedMinutesAgo, lastMinutesAgo, handler = "team", extra = {}) => ({
    id,
    token_hash: "0".repeat(64),
    customer_id: null,
    auth_user_id: OWNER.id,
    name,
    email: OWNER.email,
    status: "open",
    preview,
    telegram_root_message_id: null,
    created_at: ago(startedMinutesAgo),
    updated_at: ago(lastMinutesAgo),
    last_message_at: ago(lastMinutesAgo),
    last_seen_at: null,
    left_at: null,
    ended_at: null,
    transcript_emailed_at: null,
    transcript_message_count: 0,
    handler,
    ai_pending_message_id: null,
    ai_pending_at: null,
    handoff_reason: null,
    handed_off_at: null,
    handoff_detail: null,
    handoff_summary: null,
    handoff_telegram_message_id: null,
    handoff_posted_at: null,
    handoff_notice_claimed_at: null,
    handoff_reminded_at: null,
    team_replied_at: null,
    ai_intent: null,
    ai_router_input_tokens: 0,
    ai_router_output_tokens: 0,
    handoff_expert: null,
    email_proven_at: null,
    ...extra,
  });
  let n = 0;
  const message = (chat_id, sender, body, minutesAgo, staff_name = null) => ({
    id: ++n,
    chat_id,
    sender,
    body,
    staff_name,
    telegram_message_id: null,
    created_at: ago(minutesAgo),
    ai_expert: sender === "ai" ? "product" : null,
    ai_model: sender === "ai" ? "claude-opus-5-5" : null,
    ai_input_tokens: sender === "ai" ? 3400 : null,
    ai_output_tokens: sender === "ai" ? 90 : null,
    topics: null,
    generic_question: null,
    ai_customer_mark: null,
    ai_staff_mark: null,
    ai_marked_at: null,
  });
  const fixedReply = (chat_id, flag, body, minutesAgo) => ({
    ...message(chat_id, "ai", body, minutesAgo),
    ai_expert: `fixed:${flag}`,
    ai_model: null,
    ai_input_tokens: null,
    ai_output_tokens: null,
  });
  const week = availability(scenario, now);

  return {
    tables: {
      support_chats: [
        { ...chat(TEAM_HOURS_CHAT, "Preview Owner", "Which pillow height suits a side sleeper?", 2, 2), last_seen_at: ago(2) },
        chat(AI_TEAM_CHAT, "Jamie", "I sleep on my side and my shoulder hurts. Which pillow height should I get?", 40, 12),
        chat(AI_LAST_CHAT, "Jamie", "How long does delivery take?", 300, 298, "ai"),
        chat(AI_MARKDOWN_CHAT, "Jamie", "What's the difference between Basic and Premium?", 20, 5, "team", {
          handoff_reason: "staff_replied",
          handed_off_at: ago(5),
        }),
        chat(AI_TYPING_CHAT, "Jamie", "Do you have a showroom I can visit?", 1, 0.2, "ai", {
          ai_pending_message_id: 900,
          ai_pending_at: ago(0.1),
        }),
        chat(AI_TWO_REPLIES_CHAT, "Jamie", "Are you open on Sunday?", 12, 3, "ai"),
        chat(AI_HANDOFF_CHAT, "Jamie", "Can I change my pillow's filling after delivery?", 15, 9, "team", {
          handoff_reason: "failed",
          handed_off_at: ago(9),
          handoff_detail: "link",
          handoff_expert: "returns",
          handoff_telegram_message_id: 7000,
          handoff_posted_at: ago(9),
        }),
        chat(ASKED_TEAM_CHAT, "Jamie", "Can I speak to someone about a fitting?", 6, 2, "team", {
          handoff_reason: "customer_asked",
          handed_off_at: ago(2),
          handoff_telegram_message_id: 7001,
          handoff_posted_at: ago(2),
        }),
        chat(NEEDS_ACTION_CHAT, "Jamie", "Please change my delivery address for order #MP-1042.", 8, 4, "team", {
          handoff_reason: "needs_action",
          handed_off_at: ago(4),
          handoff_expert: "orders",
          handoff_summary: "Customer wants the delivery address on order MP-1042 changed.",
          handoff_telegram_message_id: 7002,
          handoff_posted_at: ago(4),
        }),
        chat(UNPOSTED_NOTICE_CHAT, "Jamie", "My pillow arrived damaged.", 5, 3, "team", {
          handoff_reason: "needs_action",
          handed_off_at: ago(3),
        }),
        chat(HEALTH_FLAG_CHAT, "Jamie", "My neck hurts every morning, which pillow fixes that?", 7, 1, "team", {
          handoff_reason: "health_question",
          handed_off_at: ago(1),
          handoff_detail: "flag",
          handoff_expert: "fixed:health",
          ai_intent: "Asks which pillow helps with neck pain every morning.",
          ai_router_input_tokens: 1900,
          ai_router_output_tokens: 70,
          handoff_telegram_message_id: 7003,
          handoff_posted_at: ago(1),
        }),
        chat(AI_ENDED_CHAT, "Jamie", "Do you deliver on weekends?", 90, 80, "ai", { status: "ended", ended_at: ago(78) }),
        chat(ORDER_LOOKUP_CHAT, "Jamie", "Where is my order?", 3, 2, "ai", { email_proven_at: ago(3) }),
        chat(TWO_PART_CHAT, "Jamie", "Where is my order, and which height suits a side sleeper?", 4, 3, "ai", { email_proven_at: ago(4) }),
        chat(TWO_PART_OPEN_CHAT, "Jamie", "When will my order arrive, and can I get a discount on a second pillow?", 5, 4, "team", {
          email_proven_at: ago(5),
          handoff_reason: "needs_action",
          handed_off_at: ago(4),
          handoff_detail: "open: Can I get a discount on a second pillow?",
          handoff_expert: "product",
          handoff_summary: "Asks for a discount on a second pillow.",
          handoff_telegram_message_id: 7004,
          handoff_posted_at: ago(4),
        }),
        chat(MARKED_CHAT, "Jamie", "Can I wash the pillow?", 10, 4, "ai"),
      ],
      support_chat_messages: [
        message(TEAM_HOURS_CHAT, "customer", "Which pillow height suits a side sleeper?", 2),
        message(AI_TEAM_CHAT, "customer", "I sleep on my side and my shoulder hurts. Which pillow height should I get?", 40),
        message(
          AI_TEAM_CHAT,
          "ai",
          "Side sleepers usually need a higher pillow to fill the space between the shoulder and the head. Mpillow Premium is fitted to your measurements, so the height is set for you at a fitting. Would you like me to bring in the team to suggest a time?",
          39,
        ),
        message(AI_TEAM_CHAT, "customer", "Yes please.", 30),
        message(AI_TEAM_CHAT, "staff", "Hi Jamie, Darren here. We have a fitting slot on Saturday at 11am. Shall I hold it for you?", 12, "Darren"),
        message(AI_LAST_CHAT, "customer", "How long does delivery take?", 300),
        message(
          AI_LAST_CHAT,
          "ai",
          "Ready-made pillows are delivered within 3 to 5 working days in Singapore. A fitted Mpillow Premium is made for you after your fitting, so it takes longer.",
          298,
        ),
        message(AI_MARKDOWN_CHAT, "customer", "What's the difference between Basic and Premium?", 20),
        message(
          AI_MARKDOWN_CHAT,
          "ai",
          "Both are made in Singapore. The difference is the fit:\n\n- **Mpillow Basic** comes in set heights you choose online.\n- **Mpillow Premium** is fitted to your measurements at a [fitting](/appointments).\n\nYou can compare them on the [shop page](/shop).",
          19,
        ),
        message(AI_MARKDOWN_CHAT, "customer", "Thanks! Can someone call me?", 8),
        message(AI_MARKDOWN_CHAT, "staff", "Sure, **call** you at 3pm? See [this](https://example.com) - Darren", 5, "Darren"),
        { ...message(AI_TYPING_CHAT, "customer", "Do you have a showroom I can visit?", 0.2), id: 900 },
        message(AI_TWO_REPLIES_CHAT, "customer", "Are you open on Sunday?", 12),
        { ...message(AI_TWO_REPLIES_CHAT, "ai", "Yes, the team is in on Sunday from 10am to 6pm.", 11.9), ai_expert: "fittings" },
        message(AI_TWO_REPLIES_CHAT, "customer", "How do I get fitted for a Premium?", 4),
        message(
          AI_TWO_REPLIES_CHAT,
          "ai",
          "A fitting takes about **30 minutes** and the pillow is made to your measurements.\n\n1. Book a time online.\n2. Come to the fitting and try the heights.\n3. We make your pillow and deliver it.\n\n[Book a fitting](/appointments)",
          3,
        ),
        message(AI_HANDOFF_CHAT, "customer", "Can I change my pillow's filling after delivery?", 15),
        { ...message(AI_HANDOFF_CHAT, "ai", "Yes. Fillings can be adjusted after delivery at a readjustment visit.", 14.9), ai_expert: "returns" },
        message(AI_HANDOFF_CHAT, "customer", "What does that cost, and can you send me the form?", 9.1),
        message(ASKED_TEAM_CHAT, "customer", "Do I need to book a fitting for Premium?", 6),
        message(ASKED_TEAM_CHAT, "ai", "Yes. Mpillow Premium is fitted to your measurements, so it starts with a fitting.", 5.9),
        message(ASKED_TEAM_CHAT, "customer", "Can I speak to someone about a fitting?", 2.1),
        message(NEEDS_ACTION_CHAT, "customer", "Please change my delivery address for order #MP-1042.", 4),
        message(UNPOSTED_NOTICE_CHAT, "customer", "My pillow arrived damaged.", 3),
        { ...message(HEALTH_FLAG_CHAT, "customer", "Hi! Do you deliver to Jurong?", 7), topics: ["delivery"] },
        message(HEALTH_FLAG_CHAT, "ai", "Yes, we deliver across Singapore, Jurong included.", 6.9),
        message(HEALTH_FLAG_CHAT, "customer", "My neck hurts every morning, which pillow fixes that?", 1.1),
        fixedReply(
          HEALTH_FLAG_CHAT,
          "health",
          "I'm an AI assistant, so I can't advise on anything to do with your health. I've asked our team to join. They can help you with size and fit, and for a medical concern your doctor is the right person to ask.",
          1,
        ),
        message(AI_ENDED_CHAT, "customer", "Do you deliver on weekends?", 90),
        { ...message(AI_ENDED_CHAT, "ai", "Deliveries go out on working days, Monday to Friday.", 80), ai_expert: "orders" },
        message(ORDER_LOOKUP_CHAT, "customer", "Where is my order?", 3),
        {
          ...message(
            ORDER_LOOKUP_CHAT,
            "ai",
            "Your order MP-20261201-0001 is **Shipped** with Ninja Van, sent on 3 December. [Track your parcel](https://track.example/MP-20261201-0001)",
            2,
          ),
          ai_expert: "orders",
        },
        message(TWO_PART_CHAT, "customer", "Where is my order, and which height suits a side sleeper?", 4),
        {
          ...message(
            TWO_PART_CHAT,
            "ai",
            "Your order MP-20261201-0001 is **Shipped** with Ninja Van and should arrive in 3 to 5 working days. [Track your parcel](https://track.example/MP-20261201-0001)\n\nFor a side sleeper, a **higher pillow** usually fits best, to fill the space between your shoulder and head. Mpillow Premium is set to your height at a [fitting](/appointments).",
            3,
          ),
          ai_expert: "orders+product",
          ai_input_tokens: 7300,
          ai_output_tokens: 260,
          ai_note: null,
        },
        message(TWO_PART_OPEN_CHAT, "customer", "When will my order arrive, and can I get a discount on a second pillow?", 5),
        {
          ...message(TWO_PART_OPEN_CHAT, "ai", "Your order is **Shipped** and should arrive in 3 to 5 working days.", 4),
          ai_expert: "orders",
        },
        message(MARKED_CHAT, "customer", "Can I wash the pillow?", 10),
        {
          ...message(MARKED_CHAT, "ai", "Yes. The cover comes off and can go in the washing machine on a gentle cycle.", 9.9),
          ai_customer_mark: "unhelpful",
          ai_marked_at: ago(6),
        },
        message(MARKED_CHAT, "customer", "And the filling inside?", 5),
        { ...message(MARKED_CHAT, "ai", "The filling should not be washed. Air it out in the shade instead.", 4), ai_expert: "returns" },
      ],
      ...(week ? { site_settings: [{ key: "appointments_availability", value: JSON.stringify(week) }] } : {}),
    },
  };
}
