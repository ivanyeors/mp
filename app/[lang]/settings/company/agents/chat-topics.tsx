import { ChevronRight } from "lucide-react";
import { FLAG_PRIORITY, type FlagId } from "@/lib/support/chat-fixed-replies";
import { sharePercent, topicLabel, topTopics, type TopicCount, type TopicMonth } from "@/lib/support/chat-topic-months";
import type { ThemeMonth } from "@/lib/support/chat-themes";
import { CHAT_TOPICS } from "@/lib/support/chat-topics";
import { cn } from "@/lib/utils";
import { LABEL, PANEL } from "./bits";
import { OtherQuestionsGrouped } from "./chat-themes";
import { fmtMonth } from "./format";
import { MonthSwitcher, monthsNewestFirst, pickMonth } from "./month-switcher";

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

export const TOPICS_SHOWN_FIRST = 6;
export const TOPICS_ANCHOR = "topics";

const covers = (key: string) => CHAT_TOPICS.find((t) => t.id === key)?.asks ?? null;

function TopicRow({ topic, tagged }: { topic: TopicCount; tagged: number }) {
  const p = sharePercent(topic.messages, tagged) ?? 0;
  const asks = covers(topic.key);
  return (
    <li>
      <details className="group rounded-lg open:bg-muted/40">
        <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_3.25rem_2.75rem_2.75rem] items-center gap-x-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 items-start gap-1">
            <ChevronRight className="mt-1 size-3 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true" />
            <span className="min-w-0 break-words leading-5">{topicLabel(topic.key)}</span>
          </span>
          <span className="text-right tabular-nums">
            {n(topic.messages)}
            <span className="sr-only">{topic.messages === 1 ? " message" : " messages"}</span>
          </span>
          <span className="text-right tabular-nums text-muted-foreground">
            {n(topic.chats)}
            <span className="sr-only">{topic.chats === 1 ? " chat" : " chats"}</span>
          </span>
          <span className="text-right tabular-nums">
            {tagged > 0 ? (
              <>
                {share(topic.messages, tagged)}
                <span className="sr-only"> of tagged messages</span>
              </>
            ) : (
              <span aria-hidden="true">{share(topic.messages, tagged)}</span>
            )}
          </span>
          <span aria-hidden="true" className="col-span-4 ml-4 mt-1 h-1 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-foreground/50" style={{ width: `${Math.min(p, 100)}%` }} />
          </span>
        </summary>
        <p className="px-2 pb-2 pl-6 text-xs leading-5 text-muted-foreground">{asks ? `Covers ${asks}.` : "No longer a Chat topic; kept for the months that used it."}</p>
      </details>
    </li>
  );
}

function ColumnHeads() {
  return (
    <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)_3.25rem_2.75rem_2.75rem] gap-x-2 px-2 text-[11px] text-muted-foreground">
      <span className="pl-4">Topic</span>
      <span className="text-right">Messages</span>
      <span className="text-right">Chats</span>
      <span className="text-right">Share</span>
    </div>
  );
}

export function flagsLine(month: Pick<TopicMonth, "flags">): string {
  const raised = FLAG_PRIORITY.filter((f) => month.flags[f].messages > 0);
  return raised.length ? `Flags: ${raised.map((f) => `${flagName(f)} ${n(month.flags[f].messages)}`).join(" · ")}` : "No Flags this month";
}

function MonthTopics({ month }: { month: TopicMonth }) {
  const first = month.topics.slice(0, TOPICS_SHOWN_FIRST);
  const rest = month.topics.slice(TOPICS_SHOWN_FIRST);
  return (
    <div className="space-y-3">
      {month.topics.length ? (
        <div className="space-y-1">
          <ColumnHeads />
          <ol className="space-y-0.5">
            {first.map((t) => (
              <TopicRow key={t.key} topic={t} tagged={month.tagged} />
            ))}
          </ol>
          {rest.length ? (
            <details className="group/all">
              <summary className="cursor-pointer list-none rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                <ChevronRight className="mr-1 inline size-3 transition-transform group-open/all:rotate-90" aria-hidden="true" />
                <span className="group-open/all:hidden">Show all {month.topics.length} topics</span>
                <span className="hidden group-open/all:inline">Show the top {TOPICS_SHOWN_FIRST} only</span>
              </summary>
              <ol start={TOPICS_SHOWN_FIRST + 1} className="space-y-0.5">
                {rest.map((t) => (
                  <TopicRow key={t.key} topic={t} tagged={month.tagged} />
                ))}
              </ol>
            </details>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">No tagged messages.</p>
      )}
      <div className="space-y-0.5 border-t pt-3">
        <p className="text-sm">{flagsLine(month)}</p>
        <p className="text-[11px] leading-4 text-muted-foreground">Fixed replies sent. A flagged message has no topic.</p>
      </div>
    </div>
  );
}

export function TopicsSection({
  months,
  themeMonths = [],
  themesHref,
  month: wanted,
  path,
}: {
  months: TopicMonth[] | null;
  themeMonths?: ThemeMonth[] | null;
  themesHref?: string;
  month?: string | string[];
  path: string;
}) {
  const available = monthsNewestFirst(months, themeMonths);
  const selected = pickMonth(available, wanted);
  const shown = selected ? (months?.find((m) => m.month === selected) ?? null) : null;
  return (
    <section id={TOPICS_ANCHOR} aria-labelledby="router-topics" className={cn(PANEL, "scroll-mt-4 space-y-4 p-4")}>
      <div className="space-y-1">
        <h2 id="router-topics" className={LABEL}>Topics</h2>
        <p className="max-w-3xl text-xs leading-5 text-muted-foreground">
          Customer messages the Router tagged with each Chat topic, by month. Counts only, kept after the chats are deleted. Shares are of tagged messages, so the figures are a sample of the chat.
        </p>
      </div>
      {selected ? <MonthSwitcher months={available} selected={selected} path={path} anchor={TOPICS_ANCHOR} /> : null}
      {selected ? (
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold">{fmtMonth(selected)}</h3>
          <p className="text-xs text-muted-foreground">{months === null ? "The topic figures could not be read." : shown ? coverageLine(shown) : `No topic figures for ${fmtMonth(selected)}.`}</p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{months === null ? "The topic figures could not be read." : "No month counted yet. The daily job counts this month and last month."}</p>
      )}
      <div className="grid gap-6 xl:grid-cols-2">
        {shown ? <MonthTopics month={shown} /> : null}
        <div className={cn(shown && "border-t pt-4 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0")}>
          <OtherQuestionsGrouped months={themeMonths} month={selected} filesHref={themesHref} />
        </div>
      </div>
      <details className="group/defs border-t pt-3">
        <summary className="cursor-pointer list-none text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <ChevronRight className="mr-1 inline size-3 transition-transform group-open/defs:rotate-90" aria-hidden="true" />
          What each topic covers
        </summary>
        <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {CHAT_TOPICS.map((t) => (
            <li key={t.id} className="leading-5">
              <span className="font-medium">{t.label}:</span> <span className="text-muted-foreground">{t.asks}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
