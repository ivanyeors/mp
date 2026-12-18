// Website chat (PRD-chat-ai-replies): stand-ins for the two SQL functions the
// AI reply job calls, so the real job runs against this fake database (the
// slice 11 test set, lib/support/chat-ai-eval, and any preview that triggers a
// reply). They follow the migrations:
//
//  - insert_ai_reply (20261218090000_support_chat_handoff.sql): inserts the
//    `ai` row only while the chat is the AI's, open, still waiting for that
//    message, has no Team reply and fewer than 200 messages; a Handoff reason
//    moves the chat to the team in the same step. Returns the new id or null.
//  - record_chat_route (20261218110000_support_chat_router.sql): adds the
//    Router's tokens and stores its intent while the chat is still the AI's
//    and still waiting for that message.

const same = (a, b) => a != null && b != null && String(a) === String(b);

export default function chatAiRpc() {
  const at = () => new Date().toISOString();
  return {
    rpc: {
      insert_ai_reply: (args, { tables }) => {
        const chats = tables.support_chats ?? [];
        const messages = (tables.support_chat_messages ??= []);
        const chat = chats.find((c) => c.id === args.p_chat_id);
        const inChat = messages.filter((m) => m.chat_id === args.p_chat_id);
        if (
          !chat ||
          args.p_answers == null ||
          chat.handler !== "ai" ||
          chat.status !== "open" ||
          !same(chat.ai_pending_message_id, args.p_answers) ||
          inChat.some((m) => m.sender === "staff") ||
          inChat.length >= 200
        ) {
          return null;
        }
        const id = messages.reduce((max, m) => Math.max(max, Number(m.id) || 0), 0) + 1;
        const created = at();
        messages.push({
          id,
          chat_id: args.p_chat_id,
          sender: "ai",
          body: args.p_body,
          staff_name: null,
          telegram_message_id: null,
          created_at: created,
          ai_expert: args.p_expert,
          ai_model: args.p_model,
          ai_input_tokens: args.p_in,
          ai_output_tokens: args.p_out,
          ai_note: null,
          topics: null,
          generic_question: null,
        });
        Object.assign(chat, { last_message_at: created, ai_pending_message_id: null, ai_pending_at: null });
        if (args.p_handoff_reason) {
          Object.assign(chat, {
            handler: "team",
            handoff_reason: args.p_handoff_reason,
            handed_off_at: created,
            handoff_detail: args.p_handoff_detail,
            handoff_summary: args.p_handoff_summary,
          });
        }
        return id;
      },
      record_chat_route: (args, { tables }) => {
        const chat = (tables.support_chats ?? []).find((c) => c.id === args.p_chat_id);
        if (!chat || chat.handler !== "ai" || !same(chat.ai_pending_message_id, args.p_answers)) return null;
        chat.ai_router_input_tokens = (chat.ai_router_input_tokens ?? 0) + (args.p_in ?? 0);
        chat.ai_router_output_tokens = (chat.ai_router_output_tokens ?? 0) + (args.p_out ?? 0);
        if (args.p_intent) chat.ai_intent = args.p_intent;
        return null;
      },
    },
  };
}
