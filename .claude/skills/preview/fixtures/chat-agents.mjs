// Website chat figures for the Agents page (PRD-chat-ai-replies slice 14):
// AI replies and Handoffs over the last six Singapore months, counted per
// Expert, Flag and Checker rule on the Website chat section of
// /settings/company/agents and on /settings/company/agents/chat/<id>.
// Every chat and message is made up and belongs to nobody in the fixtures.

const SGT_MS = 8 * 60 * 60_000;

const REPLIES = { product: 34, fittings: 19, orders: 27, returns: 9, account: 6, "fixed:health": 4, "fixed:privacy": 1, "fixed:distress": 0, "fixed:language": 2, "fixed:wants_person": 5, "fixed:clarify": 3 };

const HANDOFFS = [
  ["product", "outside_knowledge", null, 3],
  ["product", "failed", "price", 1],
  ["fittings", "needs_action", null, 4],
  ["orders", "order_check", "orders_empty", 2],
  ["orders", "needs_action", null, 3],
  ["orders", "failed", "link", 1],
  ["returns", "needs_action", null, 2],
  ["returns", "failed", "claims", 1],
  ["account", "customer_asked", null, 1],
  ["account", "privacy_request", "expert", 1],
  ["product", "health_question", "claims", 1],
  ["fixed:health", "health_question", "flag", 4],
  ["fixed:wants_person", "customer_asked", "flag", 5],
];

function monthStart(now, back) {
  const sgt = new Date(now.getTime() + SGT_MS);
  return Date.UTC(sgt.getUTCFullYear(), sgt.getUTCMonth() - back, 1) - SGT_MS;
}

export default function chatAgents({ now }) {
  const chats = [];
  const messages = [];
  let id = 50_000;
  for (let back = 0; back < 6; back++) {
    const start = monthStart(now, back);
    const end = back === 0 ? now.getTime() : monthStart(now, back - 1);
    const scale = 1 - back * 0.12;
    const at = (i, of) => new Date(start + ((end - start) * (i + 0.5)) / Math.max(of, 1)).toISOString();
    for (const [expert, base] of Object.entries(REPLIES)) {
      const count = Math.round(base * scale);
      for (let i = 0; i < count; i++) {
        messages.push({ id: ++id, chat_id: null, sender: "ai", body: "Sample AI reply.", staff_name: null, created_at: at(i, count), ai_expert: expert, ai_model: expert.startsWith("fixed:") ? null : "claude-opus-5-5" });
      }
    }
    for (const [expert, reason, detail, base] of HANDOFFS) {
      const count = Math.max(back % 2 === 0 ? base : base - 1, 0);
      for (let i = 0; i < count; i++) {
        const when = at(i, count);
        chats.push({
          id: `c4a7a9e0-0000-4000-8000-${String(++id).padStart(12, "0")}`,
          token_hash: "0".repeat(64),
          customer_id: null,
          auth_user_id: null,
          name: "Sample visitor",
          email: `visitor-${id}@sample.invalid`,
          status: "ended",
          preview: "Sample question",
          handler: "team",
          created_at: when,
          updated_at: when,
          last_message_at: when,
          ended_at: when,
          handoff_reason: reason,
          handed_off_at: when,
          handoff_detail: detail,
          handoff_expert: expert,
        });
      }
    }
  }
  return { tables: { support_chats: chats, support_chat_messages: messages } };
}
