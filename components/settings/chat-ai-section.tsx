"use client";

import { useCallback, useState } from "react";
import { CircleAlert, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { InfoTip } from "@/components/ui/info-tip";
import {
  CHAT_AI_DEFAULTS,
  CHAT_AI_RANGE,
  CHAT_AI_TEST_EMAILS_MAX,
  testEmailsFromText,
  type ChatAiSettings,
} from "@/lib/ai/chat-settings";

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
  "Marked unhelpful (by the customer) and marked wrong (by the team, /wrong in Telegram) are counted in the month of the reply, not the month of the mark. They cover the last 12 months: a chat and its marks are deleted at 12 months.";

export function ChatAiPanel({
  value,
  onChange,
  configured,
  aiOff = false,
  saving,
  onSave,
  usage = ["No AI replies yet this month."],
}: {
  usage?: string[] | null;
  value: ChatAiForm;
  onChange: (next: ChatAiForm) => void;
  configured: boolean;
  aiOff?: boolean;
  saving: boolean;
  onSave: () => void;
}) {
  const set = (patch: Partial<ChatAiForm>) => onChange({ ...value, ...patch });

  const wholeInput = (id: string, label: string, field: WholeField, hint: string) => {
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
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
    );
  };

  return (
    <div className="grid min-w-0 gap-4">
      {!configured && (
        <p role="status" className="flex items-start gap-2 text-sm">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          Add the Claude API key above. Until then every new chat goes to the team.
        </p>
      )}

      <div>
        <div className="flex items-center gap-2">
          <Switch id="chat-ai-enabled" checked={value.enabled} onCheckedChange={(v) => set({ enabled: v })} />
          <Label htmlFor="chat-ai-enabled">AI replies to new website chats</Label>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          {value.enabled
            ? "On. New chats in the share below, and chats from the testing emails, go to the AI."
            : "Off. Every new chat goes to the team, as today."}
        </p>
        {aiOff && (
          <p role="alert" className="mt-1.5 flex items-start gap-2 text-xs text-destructive">
            <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            The last save didn&apos;t finish, so AI replies are off for now. Save again to finish what is shown here.
          </p>
        )}
      </div>

      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        {wholeInput(
          "chat-ai-share",
          "Share of new chats (%)",
          "sharePercent",
          "0 to 100. A chat is in or out from its first message. 0 means only the emails below.",
        )}
        <div className="grid min-w-0 gap-1.5 sm:col-span-2">
          <Label htmlFor="chat-ai-test-emails">Always on for these emails (for testing)</Label>
          <Textarea
            id="chat-ai-test-emails"
            rows={3}
            placeholder="you@example.com"
            value={value.testEmailsText}
            onChange={(e) => set({ testEmailsText: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">
            One per line, up to {CHAT_AI_TEST_EMAILS_MAX}. Chats from these get the AI whatever the share, while the switch is on.
          </p>
        </div>
        {wholeInput("chat-ai-replies-per-chat", "AI replies in one chat", "repliesPerChat", "1 to 50. After that the chat goes to the team.")}
        <div className="hidden sm:block" />
        {wholeInput(
          "chat-ai-attempts-per-day",
          "AI reply attempts a day, all chats",
          "attemptsPerDay",
          "1 to 5000. An attempt counts even when it gives no reply.",
        )}
        {wholeInput(
          "chat-ai-attempts-per-email",
          "AI reply attempts a day, one email",
          "attemptsPerEmailPerDay",
          "1 to 500. An attempt counts even when it gives no reply.",
        )}
      </div>

      <div className="min-w-0 border-t pt-4">
        <h3 className="text-sm font-medium">This month</h3>
        {usage ? (
          usage.map((line) => (
            <p key={line} className="mt-1 text-sm text-muted-foreground">
              {line}
            </p>
          ))
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">Couldn&apos;t read this month&apos;s figures.</p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">{CHAT_MARKS_NOTE}</p>
      </div>

      <div>
        <Button type="button" size="sm" disabled={saving} onClick={onSave}>
          {saving ? "Saving…" : "Save website chat AI"}
        </Button>
      </div>
    </div>
  );
}

export type ChatAiInitial = { settings: ChatAiSettings; usage?: string[] | null } | { error: string };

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
          Claude can answer new chats on the website from what the site publishes, and hands a chat to the team
          when it can&apos;t. Choose which new chats get it and how much it may do.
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
            usage={initial.usage ?? null}
          />
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
