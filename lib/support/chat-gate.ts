import type { ChatAiSettings } from "@/lib/ai/chat-settings";
import { CHAT_MAX_MESSAGES } from "./chat";
import { LOOKUP_PROOF_MAX_AGE_MS } from "./chat-lookups";
import { CARD_REMOVED, NRIC_REMOVED } from "./mask";

type GateSettings = Pick<ChatAiSettings, "enabled" | "repliesPerChat" | "attemptsPerDay" | "attemptsPerEmailPerDay">;

const n = (v: number) => v.toLocaleString("en-SG");
const HOURS = LOOKUP_PROOF_MAX_AGE_MS / 3_600_000;

export const GATE_RULES = [
  {
    id: "switched_off",
    title: "Off switch",
    description: (s: GateSettings) =>
      `AI replies are ${s.enabled ? "on" : "off"} (General settings, Website chat AI). When off, or when the setting cannot be read, every message goes to the team.`,
  },
  {
    id: "handler",
    title: "The team is already answering",
    description: () => "Only a chat the AI is handling gets an AI reply. Once a person has replied or the chat was handed off, the AI stays silent in it.",
  },
  {
    id: "replies_per_chat",
    title: "Replies in one chat",
    description: (s: GateSettings) => `At most ${n(s.repliesPerChat)} AI replies in one chat. The next message goes to the team.`,
  },
  {
    id: "attempts_per_day",
    title: "Replies a day, whole site",
    description: (s: GateSettings) => `At most ${n(s.attemptsPerDay)} AI replies in 24 hours across every chat. Past that, chats go to the team.`,
  },
  {
    id: "attempts_per_email",
    title: "Replies a day, one email",
    description: (s: GateSettings) => `At most ${n(s.attemptsPerEmailPerDay)} AI replies in 24 hours to one email address. Past that, that person's chats go to the team.`,
  },
  {
    id: "chat_full",
    title: "A full chat",
    description: () => `A chat holds at most ${n(CHAT_MAX_MESSAGES)} messages. Near that, the chat goes to the team.`,
  },
  {
    id: "masking",
    title: "Card and NRIC numbers removed",
    description: () =>
      `A card number or NRIC number in a customer's message is replaced with "${CARD_REMOVED}" or "${NRIC_REMOVED}" when the message is stored, before any AI sees it.`,
  },
  {
    id: "lookup_proof",
    title: "Proof before lookups",
    description: () =>
      `The chat reads a customer's own orders, appointments, Returns or points only when they proved their email in the last ${HOURS} hours. Otherwise it gives the sign-in link instead.`,
  },
] as const;

export type GateRuleId = (typeof GATE_RULES)[number]["id"];
