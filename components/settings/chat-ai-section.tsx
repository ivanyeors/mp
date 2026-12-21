"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartColumn, CircleAlert, ChevronDown } from "lucide-react";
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
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";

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

export const AI_CHAT_FIGURES_PATH = "/settings/analytics?tab=ai-chat";

export const LIMITS_NOTE =
  "Every AI try counts, even one passed to the team. Day means the last 24 hours. Past a limit, chats go to the team.";

export function shareWords(percent: number): string {
  if (percent >= 100) return "Every new chat";
  if (percent <= 0) return "Test emails only";
  return `${percent} in 100 new chats`;
}

const count = (n: number) => n.toLocaleString("en-SG");

export function ChatAiPanel({
  value,
  onChange,
  configured,
  aiOff = false,
  saving,
  onSave,
  readOnly = false,
}: {
  readOnly?: boolean;
  value: ChatAiForm;
  onChange: (next: ChatAiForm) => void;
  configured: boolean;
  aiOff?: boolean;
  saving: boolean;
  onSave: () => void;
}) {
  const pathname = usePathname();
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
          disabled={readOnly}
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
          <Switch
            id="chat-ai-enabled"
            checked={value.enabled}
            onCheckedChange={(v) => set({ enabled: v })}
            disabled={readOnly}
          />
          <Label htmlFor="chat-ai-enabled">AI answers new chats</Label>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          {value.enabled
            ? `Hands to the team when stuck. Skips anyone the team replied to in the last ${RECENT_TEAM_CHAT_DAYS} days.`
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
          disabled={readOnly}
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
          disabled={readOnly}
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

      <Link
        href={withLocale(AI_CHAT_FIGURES_PATH, getLocaleFromPathname(pathname ?? "/") ?? DEFAULT_LOCALE)}
        className="inline-flex w-fit items-center gap-1.5 text-sm underline underline-offset-2"
      >
        <ChartColumn className="h-4 w-4" aria-hidden />
        AI chat figures in Analytics
      </Link>

      {readOnly ? null : (
        <div>
          <Button type="button" size="sm" disabled={saving} onClick={onSave}>
            {saving ? "Saving…" : "Save website chat AI"}
          </Button>
        </div>
      )}
    </div>
  );
}

export type ChatAiInitial = { settings: ChatAiSettings } | { error: string };

export function ChatAiSection({
  canEdit,
  configured,
  initial,
}: {
  canEdit: boolean;
  configured: boolean;
  initial: ChatAiInitial;
}) {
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
            readOnly={!canEdit}
            value={form}
            onChange={setForm}
            configured={configured}
            aiOff={aiOff}
            saving={saving}
            onSave={() => void save()}
          />
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
