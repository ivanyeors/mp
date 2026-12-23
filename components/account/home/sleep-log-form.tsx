"use client";

import { startTransition, useActionState, useId, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { deleteSleepLog, logSleep, type ActivityResult } from "@/app/[lang]/account/activity-actions";
import { Button } from "@/components/ui/button";
import { TimePicker } from "@/components/ui/time-picker";
import { dayLabel } from "@/lib/account-home/dates";
import { FEEL_LABELS, savedLine, type SleepChoice } from "@/lib/account-home/sleep";
import { NOT_LOGGABLE_NIGHT, SLEEP_FEELS, type SleepNight } from "@/lib/sleep/nights";
import { PointsBadge } from "./tile";

type SaveResult = { night: string; ok: true; points: number } | { night: string; ok: false; error: string; nightsMoved: boolean } | null;

const NIGHT_NAMES = ["Last night", "Night before"] as const;

const SEGMENT =
  "flex min-h-11 cursor-pointer flex-col items-center justify-center whitespace-nowrap rounded-lg px-1 py-1 text-center text-sm text-muted-foreground transition-colors has-[:checked]:bg-muted has-[:checked]:font-medium has-[:checked]:text-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring md:min-h-9";

export function SleepLogForm({
  choices,
  perNight,
  usual,
}: {
  choices: SleepChoice[];
  perNight: number;
  usual: Pick<SleepNight, "bedtime" | "wokeAt"> | null;
}) {
  const id = useId();
  const router = useRouter();
  const [picked, setPicked] = useState(choices[0]?.night ?? "");
  const [result, save, saving] = useActionState(async (_previous: SaveResult, form: FormData): Promise<SaveResult> => {
    const night = String(form.get("night") ?? "");
    const feel = form.get("feel");
    const saved = await logSleep(night, form.get("bedtime"), form.get("wokeAt"), feel === null ? null : String(feel));
    if (saved.ok) return { night, ok: true, points: saved.points };
    const nightsMoved = saved.error === NOT_LOGGABLE_NIGHT;
    if (nightsMoved) router.refresh();
    return { night, ok: false, error: saved.error, nightsMoved };
  }, null);
  const choice = choices.find((c) => c.night === picked) ?? choices[0];
  if (!choice) return null;
  const forThisNight = result?.night === choice.night;
  const shown = result && (result.ok ? forThisNight && Boolean(choice.saved) : forThisNight || result.nightsMoved) ? result : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => save(form));
  }

  return (
    <form onSubmit={submit} className="space-y-4" data-section="sleep-form">
      <fieldset>
        <legend className="sr-only">Which night</legend>
        <div className="grid grid-cols-2 gap-1 rounded-xl border p-1">
          {choices.map((c, i) => (
            <label key={c.night} className={SEGMENT}>
              <input
                type="radio"
                name="night"
                value={c.night}
                checked={c.night === choice.night}
                onChange={() => setPicked(c.night)}
                className="sr-only"
              />
              <span>{NIGHT_NAMES[i] ?? dayLabel(c.night)}</span>
              <span className="text-xs font-normal text-muted-foreground">{dayLabel(c.night)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div key={choice.night} className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label htmlFor={`${id}-bed`} className="block text-xs font-medium text-muted-foreground">
              Bedtime
            </label>
            <TimePicker id={`${id}-bed`} name="bedtime" openAt="22:00" defaultValue={choice.saved?.bedtime ?? usual?.bedtime ?? ""} />
          </div>
          <div className="space-y-1">
            <label htmlFor={`${id}-woke`} className="block text-xs font-medium text-muted-foreground">
              Woke up
            </label>
            <TimePicker id={`${id}-woke`} name="wokeAt" openAt="07:00" defaultValue={choice.saved?.wokeAt ?? usual?.wokeAt ?? ""} />
          </div>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-muted-foreground">How did your pillow feel?</legend>
          <div className="grid grid-cols-3 gap-1 rounded-xl border p-1">
            {SLEEP_FEELS.map((feel) => (
              <label key={feel} className={SEGMENT}>
                <input type="radio" name="feel" value={feel} defaultChecked={choice.saved?.feel === feel} className="sr-only" />
                <span>{FEEL_LABELS[feel]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="submit" size="sm" disabled={saving} className="max-sm:flex-1">
          {saving ? "Saving…" : "Save"}
        </Button>
        {choice.pays ? <PointsBadge points={perNight} /> : null}
        <p role="status" className="basis-full text-sm" data-section="sleep-saved">
          {shown ? (shown.ok ? savedLine(shown.points) : shown.error) : null}
        </p>
      </div>
    </form>
  );
}

export function DeleteSleepLog({ hasNights }: { hasNights: boolean }) {
  const [asking, setAsking] = useState(false);
  const [deleting, startDeleting] = useTransition();
  const [result, setResult] = useState<ActivityResult | null>(null);
  const message = result?.ok ? (hasNights ? null : "Your sleep log is deleted.") : (result?.error ?? null);

  function remove() {
    startDeleting(async () => {
      const deleted = await deleteSleepLog();
      setResult(deleted);
      if (deleted.ok) setAsking(false);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-section="sleep-delete">
      {hasNights && !asking ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="px-0"
          onClick={() => {
            setResult(null);
            setAsking(true);
          }}
        >
          Delete sleep log
        </Button>
      ) : null}
      {hasNights && asking ? (
        <div role="group" aria-label="Delete sleep log" className="flex flex-wrap items-center gap-2">
          <p className="basis-full text-sm text-foreground">Delete every night you&apos;ve logged? Points you&apos;ve earned stay.</p>
          <Button type="button" variant="destructive" size="sm" disabled={deleting} onClick={remove}>
            {deleting ? "Deleting…" : "Yes, delete"}
          </Button>
          <Button type="button" variant="outline" size="sm" autoFocus disabled={deleting} onClick={() => setAsking(false)}>
            Keep it
          </Button>
        </div>
      ) : null}
      <p role="status" className="text-sm">
        {message}
      </p>
    </div>
  );
}
