"use client";

import { useCallback, useState } from "react";
import { CircleAlert, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { InfoTip } from "@/components/ui/info-tip";
import {
  CHAT_AI_DEFAULTS,
  CHAT_AI_RANGE,
  CHAT_AI_TEST_EMAILS_MAX,
  RECENT_TEAM_CHAT_DAYS,
  testEmailsFromText,
  type ChatAiSettings,
} from "@/lib/ai/chat-settings";
import type { ChatAiMonth } from "@/lib/support/chat-ai-usage";

export type ChatAiForm = Omit<ChatAiSettings, "testEmails"> & { testEmailsText: string };

export const chatAiFormFrom = (s: ChatAiSettings): ChatAiForm => {
  const { testEmails, ...rest } = s;
  return { ...rest, testEmailsText: testEmails.join("\n") };
};

export const chatAiSettingsFromForm = (f: ChatAiForm): ChatAiSettings => {
  const { testEmailsText, ...rest } = f;
  return { ...rest, testEmails: testEmailsFromText(testEmailsText) };
};

type WholeField = keyof typeof CHAT_AI_RANGE;

export const CHAT_MARKS_NOTE =
  "Unhelpful is the customer's mark. Wrong is the team's (/wrong in Telegram). Both count in the month of the reply. Chats and marks are deleted after 12 months.";

export const LIMITS_NOTE =
  "Every AI try counts, even one passed to the team. Day means the last 24 hours. Past a limit, chats go to the team.";

export const EMPTY_MONTH: ChatAiMonth = { replies: 0, fixedReplies: 0, cost: "US$0.00", uncosted: 0, handoffs: [], topics: [] };

export function shareWords(percent: number): string {
  if (percent >= 100) return "Every new chat";
  if (percent <= 0) return "Test emails only";
  return `${percent} in 100 new chats`;
}

const count = (n: number) => n.toLocaleString("en-SG");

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
    <div className="min-w-0 rounded-md border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

const TOPIC_GRID = "grid grid-cols-4 items-center gap-x-2 gap-y-1 sm:grid-cols-[minmax(0,1fr)_repeat(4,4.5rem)]";
const TOPIC_STATS = [
  ["toTeam", "To team"],
  ["blocked", "Blocked"],
  ["unhelpful", "Unhelpful"],
  ["wrong", "Wrong"],
] as const;

const quiet = (n: number) => (n ? count(n) : <span className="text-muted-foreground/50">–</span>);

function MonthFigures({ month }: { month: ChatAiMonth }) {
  const toTeam = month.handoffs.reduce((n, h) => n + h.count, 0);
  if (month.replies === 0 && toTeam === 0) return <p className="text-sm text-muted-foreground">No AI replies yet this month.</p>;
  const handoffPeak = Math.max(0, ...month.handoffs.map((h) => h.count));
  const topicPeak = Math.max(0, ...month.topics.map((t) => t.replies));
  return (
    <div className="grid min-w-0 gap-5">
      <div className="grid grid-cols-3 gap-2">
        <Tile label="AI replies" value={count(month.replies)} sub={month.fixedReplies ? `${count(month.fixedReplies)} fixed` : undefined} />
        <Tile label="To the team" value={count(toTeam)} />
        <Tile label="Cost" value={month.cost} />
      </div>
      {month.uncosted > 0 && (
        <p className="flex items-start gap-2 text-xs">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          {count(month.uncosted)} not costed: model not in the price list.
        </p>
      )}

      {month.handoffs.length > 0 && (
        <div className="min-w-0">
          <h4 className="text-xs font-medium text-muted-foreground">Why it went to the team</h4>
          <ul className="mt-2 grid gap-2">
            {month.handoffs.map((h) => (
              <li key={h.label} className="flex min-w-0 flex-col gap-1 text-sm sm:flex-row sm:items-center sm:gap-3">
                <span className="min-w-0 sm:w-52 sm:shrink-0">{h.label}</span>
                <Bar value={h.count} peak={handoffPeak} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {month.topics.length > 0 && (
        <div className="min-w-0">
          <div className={`${TOPIC_GRID} pb-2 text-xs font-medium text-muted-foreground`}>
            <span className="col-span-4 mb-1 sm:col-span-1 sm:mb-0">Replies by topic</span>
            {TOPIC_STATS.map(([, label]) => (
              <span key={label} className="text-right">
                {label}
              </span>
            ))}
          </div>
          <ul>
            {month.topics.map((t) => (
              <li key={t.name} className={`${TOPIC_GRID} border-t py-2 text-sm`}>
                <div className="col-span-4 flex min-w-0 flex-col gap-1 sm:col-span-1 sm:flex-row sm:items-center sm:gap-3">
                  <span className="min-w-0 sm:w-48 sm:shrink-0">
                    {t.name}
                    {t.sentAsTwo ? <span className="text-xs text-muted-foreground"> · {count(t.sentAsTwo)} sent as two</span> : null}
                  </span>
                  <Bar value={t.replies} peak={topicPeak} />
                </div>
                {TOPIC_STATS.map(([key, label]) => (
                  <span key={key} className="text-right tabular-nums" title={(key === "toTeam" ? t.toTeamWhy : key === "blocked" ? t.blockedWhy : "") || undefined}>
                    <span className="sr-only">{label}: </span>
                    {quiet(t[key])}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ChatAiPanel({
  value,
  onChange,
  configured,
  aiOff = false,
  saving,
  onSave,
  month = EMPTY_MONTH,
}: {
  month?: ChatAiMonth | null;
  value: ChatAiForm;
  onChange: (next: ChatAiForm) => void;
  configured: boolean;
  aiOff?: boolean;
  saving: boolean;
  onSave: () => void;
}) {
  const set = (patch: Partial<ChatAiForm>) => onChange({ ...value, ...patch });
  const share = Number.isNaN(value.sharePercent) ? 0 : value.sharePercent;

  const wholeInput = (id: string, label: string, field: WholeField) => {
    const range = CHAT_AI_RANGE[field];
    return (
      <div className="grid min-w-0 gap-1.5">
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={range.min}
          max={range.max}
          value={Number.isNaN(value[field]) ? "" : value[field]}
          onChange={(e) => set({ [field]: e.target.value === "" ? NaN : Number(e.target.value) })}
        />
        <p className="text-xs text-muted-foreground">
          {count(range.min)}–{count(range.max)}
        </p>
      </div>
    );
  };

  return (
    <div className="grid min-w-0 gap-6">
      {!configured && (
        <p role="status" className="flex items-start gap-2 text-sm">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          Add the Claude API key above. Until then every new chat goes to the team.
        </p>
      )}

      <div>
        <div className="flex items-center gap-2">
          <Switch id="chat-ai-enabled" checked={value.enabled} onCheckedChange={(v) => set({ enabled: v })} />
          <Label htmlFor="chat-ai-enabled">AI answers new chats</Label>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          {value.enabled
            ? `Hands to the team when stuck. Skips anyone who chatted with the team in the last ${RECENT_TEAM_CHAT_DAYS} days.`
            : "Off. Every chat goes to the team."}
        </p>
        {aiOff && (
          <p role="alert" className="mt-1.5 flex items-start gap-2 text-xs text-destructive">
            <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            The last save didn&apos;t finish, so AI replies are off for now. Save again to finish what is shown here.
          </p>
        )}
      </div>

      <div className="grid min-w-0 gap-2.5 sm:max-w-xl">
        <div className="flex items-baseline justify-between gap-3">
          <span id="chat-ai-share-label" className="text-sm font-medium">
            Chats the AI answers
          </span>
          <span className="text-xl font-semibold">{share}%</span>
        </div>
        <Slider
          id="chat-ai-share"
          value={[share]}
          min={0}
          max={100}
          step={5}
          onValueChange={([v]) => set({ sharePercent: v })}
          thumbProps={{ "aria-labelledby": "chat-ai-share-label", "aria-valuetext": `${share}%, ${shareWords(share)}` }}
        />
        <p className="text-xs text-muted-foreground">{shareWords(share)}</p>
      </div>

      <div className="grid min-w-0 gap-1.5">
        <Label htmlFor="chat-ai-test-emails">Test emails</Label>
        <Textarea
          id="chat-ai-test-emails"
          rows={3}
          placeholder="you@example.com"
          value={value.testEmailsText}
          onChange={(e) => set({ testEmailsText: e.target.value })}
        />
        <p className="text-xs text-muted-foreground">One per line, up to {CHAT_AI_TEST_EMAILS_MAX}. Get the AI even at 0%.</p>
      </div>

      <div className="grid min-w-0 gap-2">
        <div className="flex items-center gap-1.5">
          <h3 className="text-sm font-medium">Max AI replies</h3>
          <InfoTip label="About the limits">{LIMITS_NOTE}</InfoTip>
        </div>
        <div className="grid min-w-0 gap-4 sm:grid-cols-3">
          {wholeInput("chat-ai-replies-per-chat", "Per chat", "repliesPerChat")}
          {wholeInput("chat-ai-attempts-per-day", "Per day, whole site", "attemptsPerDay")}
          {wholeInput("chat-ai-attempts-per-email", "Per day, one person", "attemptsPerEmailPerDay")}
        </div>
      </div>

      <div className="grid min-w-0 gap-3 border-t pt-4">
        <div className="flex items-center gap-1.5">
          <h3 className="text-sm font-medium">This month</h3>
          <InfoTip label="About these figures">{CHAT_MARKS_NOTE}</InfoTip>
        </div>
        {month ? <MonthFigures month={month} /> : <p className="text-sm text-muted-foreground">Couldn&apos;t read this month&apos;s figures.</p>}
      </div>

      <div>
        <Button type="button" size="sm" disabled={saving} onClick={onSave}>
          {saving ? "Saving…" : "Save website chat AI"}
        </Button>
      </div>
    </div>
  );
}

export type ChatAiInitial = { settings: ChatAiSettings; month?: ChatAiMonth | null } | { error: string };

export function ChatAiSection({ configured, initial }: { configured: boolean; initial: ChatAiInitial }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ChatAiForm>(chatAiFormFrom("settings" in initial ? initial.settings : CHAT_AI_DEFAULTS));
  const [saving, setSaving] = useState(false);

  const [aiOff, setAiOff] = useState(false);

  const save = useCallback(async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/settings/chat-ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(chatAiSettingsFromForm(form)),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        if (payload?.aiOff) setAiOff(true);
        throw new Error(payload?.error ?? "Couldn't save the website chat AI settings.");
      }
      setForm(chatAiFormFrom(payload.settings as ChatAiSettings));
      setAiOff(false);
      toast.success("Website chat AI saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the website chat AI settings.");
    } finally {
      setSaving(false);
    }
  }, [form]);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-lg border p-4">
      <div className="flex items-center gap-1.5">
        <CollapsibleTrigger className="text-left">
          <h2 className="text-sm font-medium">Website chat AI</h2>
        </CollapsibleTrigger>
        <InfoTip label="About website chat AI">
          Claude answers new website chats from what the site publishes, and passes a chat to the team when it
          can&apos;t help. Here you choose which chats it answers and set its limits.
        </InfoTip>
        <CollapsibleTrigger aria-label="Toggle website chat AI" className="flex flex-1 justify-end self-stretch">
          <ChevronDown
            className={`mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
          />
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className="pt-4">
        {"error" in initial ? (
          <p className="text-xs text-destructive">{initial.error}</p>
        ) : (
          <ChatAiPanel
            value={form}
            onChange={setForm}
            configured={configured}
            aiOff={aiOff}
            saving={saving}
            onSave={() => void save()}
            month={initial.month ?? null}
          />
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
