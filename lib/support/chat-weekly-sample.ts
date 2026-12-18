import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/server";
import { sendGroupMessage } from "@/lib/telegram/bot-api";
import { MP_CONFIG_TELEGRAM_CHAT_ID } from "@/lib/telegram/notify";
import { readChatHarness, type ChatHarness } from "./chat-experts";
import { previousMonths } from "./chat-agents";
import { chatExpertFigureLines, figureName, readAll, singaporeMonth, summariseExpertFigures, type FigureHandoffRow } from "./chat-figures";
import { chatRef } from "./chat-notices";
import { TOP_TOPICS_SHOWN, TOPIC_MONTHS_TABLE, topicLabel, type TopicCount } from "./chat-topic-months";

export const WEEKLY_SAMPLE_SIZE = 10;

const SGT_MS = 8 * 3_600_000;
const DAY_MS = 86_400_000;

export type SampleReplyRow = {
  id: number | string;
  chat_id: string;
  ai_expert: string | null;
  ai_model: string | null;
  ai_customer_mark: string | null;
  ai_staff_mark: string | null;
  ai_marked_at?: string | null;
  telegram_message_id: number | null;
  created_at: string;
};

const SAMPLE_COLUMNS = "id, chat_id, ai_expert, ai_model, ai_customer_mark, ai_staff_mark, ai_marked_at, telegram_message_id, created_at";

export type SampleReference = { row: SampleReplyRow; why: "marked wrong" | "marked unhelpful" | "random" };

export function isSingaporeMonday(now: Date): boolean {
  return new Date(now.getTime() + SGT_MS).getUTCDay() === 1;
}

export function isFirstSingaporeMondayOfMonth(now: Date): boolean {
  return isSingaporeMonday(now) && new Date(now.getTime() + SGT_MS).getUTCDate() <= 7;
}

export function lastMonthTopicsLine(topics: readonly TopicCount[]): string | null {
  const top = [...topics]
    .filter((t) => t.messages > 0)
    .sort((a, b) => b.messages - a.messages || a.key.localeCompare(b.key))
    .slice(0, TOP_TOPICS_SHOWN);
  if (!top.length) return null;
  return `Last month customers asked most about: ${top.map((t) => `${topicLabel(t.key)} (${t.messages.toLocaleString("en-SG")})`).join(", ")}. See the Agents page.`;
}

async function readLastMonthTopicsLine(admin: SupabaseClient, now: Date): Promise<string | null> {
  const lastMonth = previousMonths(singaporeMonth(now), 2)[1];
  const { data, error } = await admin.from(TOPIC_MONTHS_TABLE).select("key, messages, chats").eq("month", `${lastMonth}-01`).eq("kind", "topic");
  if (error) {
    console.error("[support/chat] reading last month's topic figures failed:", error.message);
    return null;
  }
  return lastMonthTopicsLine((data ?? []) as TopicCount[]);
}

export function lastSingaporeWeek(now: Date): { from: string; to: string } {
  const sgt = now.getTime() + SGT_MS;
  const daysSinceMonday = (new Date(sgt).getUTCDay() + 6) % 7;
  const thisMonday = Math.floor(sgt / DAY_MS) * DAY_MS - daysSinceMonday * DAY_MS - SGT_MS;
  return { from: new Date(thisMonday - 7 * DAY_MS).toISOString(), to: new Date(thisMonday).toISOString() };
}

const byTime = (a: SampleReplyRow, b: SampleReplyRow) => a.created_at.localeCompare(b.created_at) || String(a.id).localeCompare(String(b.id));

export function pickSampleReferences(rows: readonly SampleReplyRow[], random: () => number = Math.random): SampleReference[] {
  const wrong = rows.filter((r) => r.ai_staff_mark === "wrong").sort(byTime);
  const unhelpful = rows.filter((r) => r.ai_staff_mark !== "wrong" && r.ai_customer_mark === "unhelpful").sort(byTime);
  const pool = rows.filter((r) => r.ai_model && !r.ai_staff_mark && !r.ai_customer_mark).sort(byTime);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return [
    ...wrong.map((row) => ({ row, why: "marked wrong" as const })),
    ...unhelpful.map((row) => ({ row, why: "marked unhelpful" as const })),
    ...pool.map((row) => ({ row, why: "random" as const })),
  ].slice(0, WEEKLY_SAMPLE_SIZE);
}

export function telegramPostLink(telegramMessageId: number): string {
  return `https://t.me/c/${String(-MP_CONFIG_TELEGRAM_CHAT_ID).replace(/^100/, "")}/${telegramMessageId}`;
}

const DAY_LABEL = new Intl.DateTimeFormat("en-SG", { timeZone: "Asia/Singapore", weekday: "short", day: "numeric", month: "short" });

export function renderWeeklySample(input: {
  week: { from: string; to: string };
  replies: number;
  handoffs: number;
  expertLines: string[];
  references: SampleReference[];
  marked: { wrong: number; unhelpful: number };
  harness: ChatHarness;
  topicsLine?: string | null;
}): string {
  const lastDay = new Date(Date.parse(input.week.to) - 1);
  const marks = input.marked.wrong + input.marked.unhelpful;
  const listed = input.references.length;
  return [
    `📋 Website chat AI, last week (${DAY_LABEL.format(new Date(input.week.from))} to ${DAY_LABEL.format(lastDay)})`,
    `${input.replies} AI ${input.replies === 1 ? "reply" : "replies"} · ${input.handoffs} ${input.handoffs === 1 ? "Handoff" : "Handoffs"}`,
    ...input.expertLines,
    ...(input.topicsLine ? ["", input.topicsLine] : []),
    "",
    marks > listed
      ? `To read: ${marks} marked last week (${input.marked.wrong} wrong, ${input.marked.unhelpful} unhelpful), the first ${listed} listed, wrong first:`
      : listed
        ? `To read (${listed}${marks ? `, ${marks} marked` : ""}):`
        : "Nothing to read: no model-written replies last week.",
    ...input.references.map(
      ({ row, why }, i) =>
        `${i + 1}. #${chatRef(row.chat_id)} · ${row.ai_expert ? row.ai_expert.split("+").map((id) => figureName(id, input.harness)).join(" + ") : "AI"} · ${why} · ${
          row.telegram_message_id ? telegramPostLink(row.telegram_message_id) : "not posted to Telegram"
        }`,
    ),
    ...(input.references.length ? ["A miss becomes a test case, and where it fits a line in the Expert's file."] : []),
  ].join("\n");
}

export type WeeklySampleResult = { posted: false; why: "not_monday" | "no_ai_activity" } | { posted: boolean; references: number };

export async function postWeeklyAiSample(
  now: Date,
  opts: { admin?: SupabaseClient; random?: () => number; harness?: ChatHarness } = {},
): Promise<WeeklySampleResult> {
  if (!isSingaporeMonday(now)) return { posted: false, why: "not_monday" };
  const admin = opts.admin ?? supabaseAdmin();
  const week = lastSingaporeWeek(now);
  const readReplies = (column: "created_at" | "ai_marked_at", what: string) =>
    readAll<SampleReplyRow>(
      (a, b) =>
        admin
          .from("support_chat_messages")
          .select(SAMPLE_COLUMNS)
          .eq("sender", "ai")
          .gte(column, week.from)
          .lt(column, week.to)
          .order(column, { ascending: true })
          .order("id", { ascending: true })
          .range(a, b),
      what,
    );
  const [replies, marked, handoffs] = await Promise.all([
    readReplies("created_at", "last week's AI replies"),
    readReplies("ai_marked_at", "last week's marks"),
    readAll<FigureHandoffRow>(
      (a, b) =>
        admin
          .from("support_chats")
          .select("handoff_expert, handoff_reason, handoff_detail")
          .gte("handed_off_at", week.from)
          .lt("handed_off_at", week.to)
          .order("handed_off_at", { ascending: true })
          .order("id", { ascending: true })
          .range(a, b),
      "last week's Handoffs",
    ),
  ]);
  if (!replies.length && !marked.length && !handoffs.length) return { posted: false, why: "no_ai_activity" };
  const harness = opts.harness ?? readChatHarness();
  const markedIds = new Set(marked.map((r) => String(r.id)));
  const unmarked = replies.filter((r) => !markedIds.has(String(r.id)) && !r.ai_customer_mark && !r.ai_staff_mark);
  const references = pickSampleReferences([...marked, ...unmarked], opts.random);
  const wrong = marked.filter((r) => r.ai_staff_mark === "wrong").length;
  const topicsLine = isFirstSingaporeMondayOfMonth(now) ? await readLastMonthTopicsLine(admin, now) : null;
  const sent = await sendGroupMessage(
    renderWeeklySample({
      week,
      replies: replies.length,
      handoffs: handoffs.length,
      expertLines: chatExpertFigureLines(summariseExpertFigures(replies, handoffs, marked), harness),
      references,
      marked: { wrong, unhelpful: marked.filter((r) => r.ai_staff_mark !== "wrong" && r.ai_customer_mark === "unhelpful").length },
      harness,
      topicsLine,
    }),
  );
  if (!sent.ok) console.error("[support/chat] posting the weekly AI sample failed:", sent.error);
  return { posted: sent.ok, references: references.length };
}
