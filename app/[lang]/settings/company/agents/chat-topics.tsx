import { FLAG_PRIORITY, type FlagId } from "@/lib/support/chat-fixed-replies";
import { sharePercent, topicLabel, topTopics, type TopicMonth } from "@/lib/support/chat-topic-months";
import type { ThemeMonth } from "@/lib/support/chat-themes";
import { CHAT_TOPICS } from "@/lib/support/chat-topics";
import { cn } from "@/lib/utils";
import { LABEL, PANEL } from "./bits";
import { OtherQuestionsGrouped } from "./chat-themes";
import { fmtMonth } from "./format";

const n = (v: number) => v.toLocaleString("en-SG");
const share = (messages: number, tagged: number) => {
  const p = sharePercent(messages, tagged);
  return p === null ? "–" : `${p}%`;
};
const flagName = (id: FlagId) => `${id[0].toUpperCase()}${id.slice(1).replaceAll("_", " ")}`;

export const SAMPLE_NOTE = "Chats handled by the team, and messages after a Handoff, are not counted.";

export function coverageLine(month: Pick<TopicMonth, "tagged" | "customerMessages">): string {
  return `Tagged ${n(month.tagged)} of ${n(month.customerMessages)} customer messages. ${SAMPLE_NOTE}`;
}

export function AskedAbout({ months, month }: { months: TopicMonth[] | null; month: string }) {
  if (!months) return <p className="text-xs text-muted-foreground">This month&apos;s topics could not be read.</p>;
  const current = months.find((m) => m.month === month);
  const top = current ? topTopics(current) : [];
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">Asked about this month</p>
      {current && top.length ? (
        <>
          <ol className="mt-1 space-y-1 text-sm">
            {top.map((t) => {
              const p = sharePercent(t.messages, current.tagged) ?? 0;
              return (
                <li key={t.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
                  <span className="truncate">{topicLabel(t.key)}</span>
                  <span className="text-right tabular-nums text-muted-foreground">{p}%</span>
                  <span aria-hidden="true" className="col-span-2 h-1 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-foreground/60" style={{ width: `${Math.min(p, 100)}%` }} />
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="mt-1.5 text-[11px] leading-4 text-muted-foreground">Share of {n(current.tagged)} tagged messages. A message can have two topics.</p>
        </>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">No tagged messages yet this month.</p>
      )}
    </div>
  );
}

function MonthTable({ month }: { month: TopicMonth }) {
  return (
    <section aria-labelledby={`topics-${month.month}`} className="space-y-2">
      <h3 id={`topics-${month.month}`} className="text-sm font-semibold">{fmtMonth(month.month)}</h3>
      <p className="text-xs text-muted-foreground">{coverageLine(month)}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="py-1 pr-2 sm:pr-3 font-medium">Topic</th>
              <th scope="col" className="py-1 pr-2 sm:pr-3 text-right font-medium">Messages</th>
              <th scope="col" className="py-1 pr-2 sm:pr-3 text-right font-medium">Chats</th>
              <th scope="col" className="py-1 text-right font-medium">Share</th>
            </tr>
          </thead>
          <tbody>
            {month.topics.length ? (
              month.topics.map((t) => (
                <tr key={t.key} className="border-t">
                  <th scope="row" className="py-1.5 pr-2 sm:pr-3 text-left font-normal">{topicLabel(t.key)}</th>
                  <td className="py-1.5 pr-2 sm:pr-3 text-right tabular-nums">{n(t.messages)}</td>
                  <td className="py-1.5 pr-2 sm:pr-3 text-right tabular-nums">{n(t.chats)}</td>
                  <td className="py-1.5 text-right tabular-nums">{share(t.messages, month.tagged)}</td>
                </tr>
              ))
            ) : (
              <tr className="border-t">
                <td colSpan={4} className="py-1.5 text-xs text-muted-foreground">No tagged messages.</td>
              </tr>
            )}
          </tbody>
          <tbody>
            <tr className="border-t-2">
              <th scope="col" colSpan={4} className="pb-1 pt-3 text-left text-xs font-medium text-muted-foreground">Flags: Fixed reply sent (a flagged message has no topic)</th>
            </tr>
            {FLAG_PRIORITY.map((flag) => (
              <tr key={flag} className="border-t">
                <th scope="row" className="py-1.5 pr-2 sm:pr-3 text-left font-normal">{flagName(flag)}</th>
                <td className="py-1.5 pr-2 sm:pr-3 text-right tabular-nums">{n(month.flags[flag].messages)}</td>
                <td className="py-1.5 pr-2 sm:pr-3 text-right tabular-nums">{n(month.flags[flag].chats)}</td>
                <td className="py-1.5 text-right text-muted-foreground">–</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function TopicsSection({ months, themeMonths = [], themesHref }: { months: TopicMonth[] | null; themeMonths?: ThemeMonth[] | null; themesHref?: string }) {
  return (
    <section aria-labelledby="router-topics" className={cn(PANEL, "space-y-5 p-4")}>
      <div className="space-y-1">
        <h2 id="router-topics" className={LABEL}>Topics</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          How many customer messages the Router tagged with each Chat topic, and how often each Flag&apos;s Fixed reply was sent, by month. Counts only, kept after the chats are deleted. Shares are of tagged messages, so the figures are a sample of the chat.
        </p>
      </div>
      {months === null ? (
        <p className="text-xs text-muted-foreground">The topic figures could not be read.</p>
      ) : months.length === 0 ? (
        <p className="text-xs text-muted-foreground">No month counted yet. The daily job counts this month and last month.</p>
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          {months.map((m) => (
            <MonthTable key={m.month} month={m} />
          ))}
        </div>
      )}
      <div className="border-t pt-4">
        <OtherQuestionsGrouped months={themeMonths} filesHref={themesHref} />
      </div>
      <div className="space-y-2 border-t pt-4">
        <h3 className="text-sm font-semibold">The topics</h3>
        <ul className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {CHAT_TOPICS.map((t) => (
            <li key={t.id} className="leading-5">
              <span className="font-medium">{t.label}:</span> <span className="text-muted-foreground">{t.asks}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
