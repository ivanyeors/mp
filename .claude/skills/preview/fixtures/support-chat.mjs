// An open website chat owned by the preview Owner, opened at
// /support?chat=00000000-0000-4000-8000-0000c4a70001#contact (shot signed in).
// Team hours come from the scenario:
//   support-team-open    every day 00:00 to 24:00, so the team is in now
//   support-team-closed  one window, 10:00 to 19:00 two days from now (Singapore time)
// Any other scenario leaves Team hours at the app's default week.
import { OWNER } from "./base.mjs";

const CHAT_ID = "00000000-0000-4000-8000-0000c4a70001";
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
  const at = new Date(now.getTime() - 2 * 60_000).toISOString();
  const week = availability(scenario, now);
  return {
    tables: {
      support_chats: [
        {
          id: CHAT_ID,
          token_hash: "0".repeat(64),
          customer_id: null,
          auth_user_id: OWNER.id,
          name: "Preview Owner",
          email: OWNER.email,
          status: "open",
          preview: "Which pillow height suits a side sleeper?",
          telegram_root_message_id: null,
          created_at: at,
          updated_at: at,
          last_message_at: at,
          last_seen_at: at,
          left_at: null,
          ended_at: null,
          transcript_emailed_at: null,
          transcript_message_count: 0,
        },
      ],
      support_chat_messages: [
        {
          id: 1,
          chat_id: CHAT_ID,
          sender: "customer",
          body: "Which pillow height suits a side sleeper?",
          staff_name: null,
          telegram_message_id: null,
          created_at: at,
        },
      ],
      ...(week ? { site_settings: [{ key: "appointments_availability", value: JSON.stringify(week) }] } : {}),
    },
  };
}
