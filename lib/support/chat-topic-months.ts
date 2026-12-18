import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/server";
import { previousMonths } from "./chat-agents";
import { monthRange, readAll, singaporeMonth, summariseExpertFigures } from "./chat-figures";
import { FLAG_PRIORITY, fixedReplyExpert, type FlagId } from "./chat-fixed-replies";
import { CHAT_TOPICS } from "./chat-topics";

export const TOPIC_MONTHS_TABLE = "support_chat_topic_months";
export const TOPIC_MONTHS_REWRITTEN = 2;
export const TOP_TOPICS_SHOWN = 5;

export type TopicMonthKind = "topic" | "flag" | "total";
export type TopicMonthTotal = "customer_messages" | "tagged";
export type TopicMonthRow = { month: string; kind: TopicMonthKind; key: string; messages: number; chats: number };

export type TopicMessageRow = { chat_id: string; sender: string; topics: string[] | null; ai_expert: string | null };

const monthDate = (month: string) => `${month}-01`;

function counted(rows: readonly TopicMessageRow[]): { messages: number; chats: number } {
  return { messages: rows.length, chats: new Set(rows.map((r) => r.chat_id)).size };
}

export function countTopicMonth(month: string, rows: readonly TopicMessageRow[]): TopicMonthRow[] {
  const date = monthDate(month);
  const customer = rows.filter((r) => r.sender === "customer");
  const replies = rows.filter((r) => r.sender === "ai");
  const tagged = customer.filter((r) => r.topics?.length);
  const byTopic = new Map<string, TopicMessageRow[]>();
  for (const r of tagged) for (const id of new Set(r.topics)) byTopic.set(id, [...(byTopic.get(id) ?? []), r]);
  const figures = summariseExpertFigures(replies, []);
  return [
    ...[...byTopic].map(([key, of]): TopicMonthRow => ({ month: date, kind: "topic", key, ...counted(of) })),
    ...FLAG_PRIORITY.map((flag): TopicMonthRow => {
      const name = fixedReplyExpert(flag);
      const messages = figures.find((f) => f.name === name)?.replies ?? 0;
      return { month: date, kind: "flag", key: flag, messages, chats: counted(replies.filter((r) => r.ai_expert === name)).chats };
    }),
    { month: date, kind: "total", key: "customer_messages", ...counted(customer) },
    { month: date, kind: "total", key: "tagged", ...counted(tagged) },
  ];
}

const sameRow = (a: Pick<TopicMonthRow, "kind" | "key">, b: Pick<TopicMonthRow, "kind" | "key">) => a.kind === b.kind && a.key === b.key;

async function rewriteMonth(admin: SupabaseClient, month: string, now: Date): Promise<void> {
  const { from, to } = monthRange(month);
  const rows = await readAll<TopicMessageRow>(
    (a, b) =>
      admin
        .from("support_chat_messages")
        .select("chat_id, sender, topics, ai_expert")
        .in("sender", ["customer", "ai"])
        .gte("created_at", from)
        .lt("created_at", to)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(a, b),
    `chat messages of ${month}`,
  );
  const fresh = countTopicMonth(month, rows);
  const { data: stored, error: readError } = await admin.from(TOPIC_MONTHS_TABLE).select("kind, key").eq("month", monthDate(month));
  if (readError) throw new Error(`Could not read the stored topic figures of ${month}: ${readError.message}`);
  const gone = ((stored ?? []) as Pick<TopicMonthRow, "kind" | "key">[])
    .filter((s) => !fresh.some((f) => sameRow(f, s)))
    .map((s): TopicMonthRow => ({ month: monthDate(month), kind: s.kind, key: s.key, messages: 0, chats: 0 }));
  const updated_at = now.toISOString();
  const { error } = await admin
    .from(TOPIC_MONTHS_TABLE)
    .upsert([...fresh, ...gone].map((r) => ({ ...r, updated_at })), { onConflict: "month,kind,key" });
  if (error) throw new Error(`Could not store the topic figures of ${month}: ${error.message}`);
}

export async function runChatTopicMonths(admin: SupabaseClient, now: Date): Promise<{ months: number } | { error: string }> {
  try {
    const months = previousMonths(singaporeMonth(now), TOPIC_MONTHS_REWRITTEN);
    for (const month of months) await rewriteMonth(admin, month, now);
    return { months: months.length };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "chat topic figures failed" };
  }
}

export type TopicCount = { key: string; messages: number; chats: number };
export type TopicMonth = { month: string; topics: TopicCount[]; flags: Record<FlagId, TopicCount>; customerMessages: number; tagged: number };

export function groupTopicMonths(rows: readonly TopicMonthRow[]): TopicMonth[] {
  const byMonth = new Map<string, TopicMonthRow[]>();
  for (const r of rows) byMonth.set(r.month.slice(0, 7), [...(byMonth.get(r.month.slice(0, 7)) ?? []), r]);
  return [...byMonth]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, of]) => {
      const total = (key: TopicMonthTotal) => of.find((r) => r.kind === "total" && r.key === key)?.messages ?? 0;
      const flag = (key: FlagId): TopicCount => {
        const r = of.find((x) => x.kind === "flag" && x.key === key);
        return { key, messages: r?.messages ?? 0, chats: r?.chats ?? 0 };
      };
      return {
        month,
        topics: of
          .filter((r) => r.kind === "topic" && r.messages > 0)
          .map(({ key, messages, chats }) => ({ key, messages, chats }))
          .sort((a, b) => b.messages - a.messages || a.key.localeCompare(b.key)),
        flags: Object.fromEntries(FLAG_PRIORITY.map((f) => [f, flag(f)])) as Record<FlagId, TopicCount>,
        customerMessages: total("customer_messages"),
        tagged: total("tagged"),
      };
    });
}

export async function readChatTopicMonths(admin: SupabaseClient = supabaseAdmin()): Promise<TopicMonth[]> {
  const rows = await readAll<TopicMonthRow>(
    (a, b) =>
      admin
        .from(TOPIC_MONTHS_TABLE)
        .select("month, kind, key, messages, chats")
        .order("month", { ascending: false })
        .order("kind", { ascending: true })
        .order("key", { ascending: true })
        .range(a, b),
    "monthly topic figures",
  );
  return groupTopicMonths(rows);
}

export function topicLabel(id: string): string {
  return CHAT_TOPICS.find((t) => t.id === id)?.label ?? `${id} (retired)`;
}

export function sharePercent(messages: number, tagged: number): number | null {
  return tagged > 0 ? Math.round((100 * messages) / tagged) : null;
}

export function topTopics(month: TopicMonth, count: number = TOP_TOPICS_SHOWN): TopicCount[] {
  return month.topics.slice(0, count);
}
