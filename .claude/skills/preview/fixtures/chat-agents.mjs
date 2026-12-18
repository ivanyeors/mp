// Website chat figures for the Agents page (PRD-chat-ai-replies slice 14):
// AI replies and Handoffs over the last six Singapore months, counted per
// Expert, Flag and Checker rule on the Website chat section of
// /settings/company/agents and on /settings/company/agents/chat/<id>.
// Slice 16 adds two-part replies (ai_expert "a+b", some sent as the two
// answers, ai_note composer_fallback) for the Composer card; slice 15's
// marks (unhelpful, wrong) fall on a few model-written replies.
// Slice 17 adds support_chat_topic_months: four months of made-up counts per
// Chat topic and Flag for the Router card and the Router page's Topics
// section, with one retired topic id in the oldest month.
// Slice 18 adds support_chat_theme_months: three grouped months of made-up
// Themes for "Other questions, grouped", one sampled and one with none kept.
// Every chat and message is made up and belongs to nobody in the fixtures.

const SGT_MS = 8 * 60 * 60_000;

const REPLIES = { product: 34, fittings: 19, orders: 27, returns: 9, account: 6, "fixed:health": 4, "fixed:privacy": 1, "fixed:distress": 0, "fixed:language": 2, "fixed:wants_person": 5, "fixed:clarify": 3 };

const TWO_PART = { "orders+product": 6, "fittings+product": 4, "product+returns": 2 };
const FELL_BACK_EVERY = 4;
const UNHELPFUL_EVERY = 9;
const WRONG_EVERY = 13;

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

const TOPIC_COUNTS = {
  sizing_and_fit: 41, delivery: 33, prices: 27, product_choice: 22, order_status: 18, booking: 14, care: 9,
  fitting_process: 8, locations_and_hours: 7, service_fees: 6, returns_and_exchanges: 5, promotions: 4, payment: 3,
  warranty_and_adjustments: 3, points_and_account: 2, gifts_and_family: 2, complaint: 1, other: 6,
};
const TOPIC_FLAGS = { distress: 0, privacy: 1, health: 4, language: 2, wants_person: 5 };

function monthDate(now, back) {
  const sgt = new Date(now.getTime() + SGT_MS);
  return new Date(Date.UTC(sgt.getUTCFullYear(), sgt.getUTCMonth() - back, 1)).toISOString().slice(0, 10);
}

function topicMonths(now) {
  const rows = [];
  for (let back = 0; back < 4; back++) {
    const month = monthDate(now, back);
    const scale = back === 0 ? 0.55 : 1 - back * 0.15;
    const updated_at = now.toISOString();
    let tagged = 0;
    for (const [key, base] of Object.entries(TOPIC_COUNTS)) {
      const messages = Math.round(base * scale);
      if (!messages) continue;
      tagged += messages;
      rows.push({ month, kind: "topic", key, messages, chats: Math.max(1, Math.round(messages * 0.8)), updated_at });
    }
    if (back === 3) rows.push({ month, kind: "topic", key: "pillow_sprays", messages: 3, chats: 3, updated_at });
    for (const [key, base] of Object.entries(TOPIC_FLAGS)) {
      const messages = Math.round(base * scale);
      rows.push({ month, kind: "flag", key, messages, chats: messages, updated_at });
    }
    const taggedMessages = Math.round(tagged * 0.85);
    rows.push({ month, kind: "total", key: "tagged", messages: taggedMessages, chats: Math.round(taggedMessages * 0.7), updated_at });
    rows.push({ month, kind: "total", key: "customer_messages", messages: Math.round(taggedMessages * 1.9), chats: Math.round(taggedMessages * 0.9), updated_at });
  }
  return rows;
}

const THEMES = [
  { name: "Pillow sprays", description: "Whether the shop sells a spray to freshen a pillow.", customers: 14, questions: 19 },
  { name: "Travel pillows", description: "Whether there is a smaller pillow for travel or for a car seat.", customers: 9, questions: 11 },
  { name: "Pillows for pets", description: "Whether a pillow can be made for a dog or a cat.", customers: 7, questions: 7 },
  { name: "Gift wrapping", description: "Whether an order can be wrapped and sent as a gift with a note.", customers: 5, questions: 6 },
];

function themeMonths(now) {
  const grouped_at = now.toISOString();
  return [
    { month: monthDate(now, 1), questions: 214, customers: 163, sampled: false, themes: THEMES, grouped_at },
    { month: monthDate(now, 2), questions: 2000, customers: 1482, sampled: true, themes: THEMES.slice(0, 2), grouped_at },
    { month: monthDate(now, 3), questions: 31, customers: 27, sampled: false, themes: [], grouped_at },
  ];
}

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
        const model = !expert.startsWith("fixed:");
        messages.push({
          id: ++id,
          chat_id: null,
          sender: "ai",
          body: "Sample AI reply.",
          staff_name: null,
          created_at: at(i, count),
          ai_expert: expert,
          ai_model: model ? "claude-opus-5-5" : null,
          ai_customer_mark: model && i % UNHELPFUL_EVERY === 1 ? "unhelpful" : null,
          ai_staff_mark: model && i % WRONG_EVERY === 2 ? "wrong" : null,
          ai_marked_at: model && (i % UNHELPFUL_EVERY === 1 || i % WRONG_EVERY === 2) ? at(i, count) : null,
        });
      }
    }
    let twoParts = 0;
    for (const [experts, base] of Object.entries(TWO_PART)) {
      const count = Math.round(base * scale);
      for (let i = 0; i < count; i++) {
        messages.push({
          id: ++id,
          chat_id: null,
          sender: "ai",
          body: "Sample two-part AI reply.",
          staff_name: null,
          created_at: at(i, count),
          ai_expert: experts,
          ai_model: "claude-opus-5-5",
          ai_note: ++twoParts % FELL_BACK_EVERY === 0 ? "composer_fallback" : null,
          ai_customer_mark: i === 1 ? "unhelpful" : null,
          ai_marked_at: i === 1 ? at(i, count) : null,
        });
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
  return { tables: { support_chats: chats, support_chat_messages: messages, support_chat_topic_months: topicMonths(now), support_chat_theme_months: themeMonths(now) } };
}
