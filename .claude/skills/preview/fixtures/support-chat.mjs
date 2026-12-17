// Website chat (PRD-chat-ai-replies slice 03): two chats of the signed-in
// Owner, so the chat window, the Support page's chat card and "Your chats"
// show an AI reply. Every message is made up.
//
//  - A chat with a customer message, an AI reply, the join banner and a Team
//    reply: /support?chat=c4a1b7e2-0000-4000-8000-0000000000a1#contact
//  - A chat whose last message is an AI reply, for "AI assistant: " on the
//    Support page's chat card and "AI assistant replied" in the status line:
//    /support?chat=d72f9c05-0000-4000-8000-0000000000a2#contact

import { OWNER } from "./base.mjs";

export const AI_TEAM_CHAT = "c4a1b7e2-0000-4000-8000-0000000000a1";
export const AI_LAST_CHAT = "d72f9c05-0000-4000-8000-0000000000a2";

export default function supportChat({ now }) {
  const ago = (minutes) => new Date(now.getTime() - minutes * 60_000).toISOString();
  const chat = (id, preview, startedMinutesAgo, lastMinutesAgo) => ({
    id,
    token_hash: "0".repeat(64),
    customer_id: null,
    auth_user_id: OWNER.id,
    name: "Jamie",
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
    handler: "team",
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

  return {
    tables: {
      support_chats: [
        chat(AI_TEAM_CHAT, "I sleep on my side and my shoulder hurts. Which pillow height should I get?", 40, 12),
        chat(AI_LAST_CHAT, "How long does delivery take?", 300, 298),
      ],
      support_chat_messages: [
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
      ],
    },
  };
}
