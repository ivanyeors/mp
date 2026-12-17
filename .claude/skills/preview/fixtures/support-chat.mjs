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

import { OWNER } from "./base.mjs";

export const TEAM_HOURS_CHAT = "00000000-0000-4000-8000-0000c4a70001";
export const AI_TEAM_CHAT = "c4a1b7e2-0000-4000-8000-0000000000a1";
export const AI_LAST_CHAT = "d72f9c05-0000-4000-8000-0000000000a2";
export const AI_MARKDOWN_CHAT = "e83a0d16-0000-4000-8000-0000000000a3";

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
  const chat = (id, name, preview, startedMinutesAgo, lastMinutesAgo, handler = "team") => ({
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
  });
  const week = availability(scenario, now);

  return {
    tables: {
      support_chats: [
        { ...chat(TEAM_HOURS_CHAT, "Preview Owner", "Which pillow height suits a side sleeper?", 2, 2), last_seen_at: ago(2) },
        chat(AI_TEAM_CHAT, "Jamie", "I sleep on my side and my shoulder hurts. Which pillow height should I get?", 40, 12),
        chat(AI_LAST_CHAT, "Jamie", "How long does delivery take?", 300, 298, "ai"),
        chat(AI_MARKDOWN_CHAT, "Jamie", "What's the difference between Basic and Premium?", 20, 5),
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
      ],
      ...(week ? { site_settings: [{ key: "appointments_availability", value: JSON.stringify(week) }] } : {}),
    },
  };
}
