"use client";

import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import type { ChatAiFigures } from "@/lib/support/chat-ai-usage";
import { getAiChatFigures } from "./ai-chat-actions";

export const CHAT_MARKS_NOTE =
  "Unhelpful is the customer's mark. Wrong is the team's (/wrong in Telegram). Both count when the reply was sent. Chats and marks are deleted after 12 months.";

const count = (n: number) => n.toLocaleString("en-SG");

const TOPIC_GRID = "grid grid-cols-4 items-center gap-x-2 gap-y-1 sm:grid-cols-[minmax(0,1fr)_repeat(4,4.5rem)]";
const TOPIC_STATS = [
  ["toTeam", "To team"],
  ["blocked", "Blocked"],
  ["unhelpful", "Unhelpful"],
  ["wrong", "Wrong"],
] as const;

function Bar({ value, peak }: { value: number; peak: number }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <div
        aria-hidden
        className="h-2 shrink-0 rounded-r-[4px] bg-foreground/60"
        style={{ width: `calc((100% - 3rem) * ${peak ? value / peak : 0})` }}
      />
      <span className="text-xs tabular-nums">{count(value)}</span>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="min-w-0 gap-1 py-4">
      <CardHeader className="gap-1 px-4">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-lg tabular-nums sm:text-2xl">{value}</CardTitle>
      </CardHeader>
      {sub && <CardContent className="px-4 text-xs text-muted-foreground">{sub}</CardContent>}
    </Card>
  );
}

const quiet = (n: number) => (n ? count(n) : <span className="text-muted-foreground/50">–</span>);

export function AiChatFigures({ figures }: { figures: ChatAiFigures }) {
  const toTeam = figures.handoffs.reduce((n, h) => n + h.count, 0);
  if (figures.replies === 0 && toTeam === 0) {
    return (
      <Card className="py-4">
        <CardContent className="px-4 text-sm text-muted-foreground sm:px-6">No AI chat replies in this period.</CardContent>
      </Card>
    );
  }
  const handoffPeak = Math.max(0, ...figures.handoffs.map((h) => h.count));
  const topicPeak = Math.max(0, ...figures.topics.map((t) => t.replies));
  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <Tile label="AI replies" value={count(figures.replies)} sub={figures.fixedReplies ? `${count(figures.fixedReplies)} fixed` : undefined} />
        <Tile label="To the team" value={count(toTeam)} />
        <Tile label="Cost" value={figures.cost} />
      </div>
      {figures.uncosted > 0 && (
        <p className="flex items-start gap-2 text-xs">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          {count(figures.uncosted)} not costed: model not in the price list.
        </p>
      )}

      {figures.handoffs.length > 0 && (
        <Card className="min-w-0 gap-4 py-4 sm:py-6">
          <CardHeader className="px-4 sm:px-6">
            <CardTitle className="text-base">Why it went to the team</CardTitle>
          </CardHeader>
          <CardContent className="px-4 sm:px-6">
            <ul className="grid gap-2">
              {figures.handoffs.map((h) => (
                <li key={h.label} className="flex min-w-0 flex-col gap-1 text-sm sm:flex-row sm:items-center sm:gap-3">
                  <span className="min-w-0 sm:w-52 sm:shrink-0">{h.label}</span>
                  <Bar value={h.count} peak={handoffPeak} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {figures.topics.length > 0 && (
        <Card className="min-w-0 gap-4 py-4 sm:py-6">
          <CardHeader className="px-4 sm:px-6">
            <div className="flex items-center gap-1.5">
              <CardTitle className="text-base">Replies by topic</CardTitle>
              <InfoTip label="About the marks">{CHAT_MARKS_NOTE}</InfoTip>
            </div>
          </CardHeader>
          <CardContent className="px-4 sm:px-6">
            <div className={`${TOPIC_GRID} pb-2 text-xs font-medium text-muted-foreground`}>
              <span className="hidden sm:block" />
              {TOPIC_STATS.map(([, label]) => (
                <span key={label} className="text-right">
                  {label}
                </span>
              ))}
            </div>
            <ul>
              {figures.topics.map((t) => (
                <li key={t.name} className={`${TOPIC_GRID} border-t py-2 text-sm`}>
                  <div className="col-span-4 flex min-w-0 flex-col gap-1 sm:col-span-1 sm:flex-row sm:items-center sm:gap-3">
                    <span className="min-w-0 sm:w-48 sm:shrink-0">
                      {t.name}
                      {t.sentAsTwo ? <span className="text-xs text-muted-foreground"> · {count(t.sentAsTwo)} sent as two</span> : null}
                    </span>
                    <Bar value={t.replies} peak={topicPeak} />
                  </div>
                  {TOPIC_STATS.map(([key, label]) => (
                    <span
                      key={key}
                      className="text-right tabular-nums"
                      title={(key === "toTeam" ? t.toTeamWhy : key === "blocked" ? t.blockedWhy : "") || undefined}
                    >
                      <span className="sr-only">{label}: </span>
                      {quiet(t[key])}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function AiChatTab({ from, to }: { from: string; to: string }) {
  const { data, error, loading, reload } = useKeyedLoad(`${from}|${to}`, () => getAiChatFigures(from, to));
  if (loading) return <Skeleton className="h-[420px] w-full rounded-xl" />;
  if (error || !data) {
    return (
      <Card>
        <CardHeader>
          <CardDescription>{error ?? "Couldn't load the AI chat figures."}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={reload}>Try again</Button>
        </CardContent>
      </Card>
    );
  }
  return <AiChatFigures figures={data} />;
}
