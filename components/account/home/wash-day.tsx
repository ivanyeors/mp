"use client";

import { useState, useTransition } from "react";
import { setWashDay } from "@/app/[lang]/account/activity-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { WASH_DAYS, WEEKDAYS, closingNote, type WashDayCloses } from "@/lib/account-home/care";
import { washKey, type WashDay } from "@/lib/care/schedule";
import { cn } from "@/lib/utils";

export function WashDaySetting({ day, closes }: { day: WashDay; closes: WashDayCloses }) {
  const [chosen, setChosen] = useState<WashDay>(day);
  const [saved, setSaved] = useState<WashDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ day: WashDay; from: WashDay; open: boolean } | null>(null);
  const [saving, startSaving] = useTransition();

  const save = (next: WashDay) => {
    const before = chosen;
    setChosen(next);
    setSaved(null);
    setError(null);
    startSaving(async () => {
      const result = await setWashDay(next, (closes[next] ?? []).map(washKey));
      if (result.ok) {
        setSaved(next);
      } else {
        setChosen(before);
        setError(result.error);
      }
    });
  };

  const choose = (next: WashDay) => {
    if (next === chosen || saving) return;
    if (closes[next]?.length) setAsking({ day: next, from: chosen, open: true });
    else save(next);
  };

  const keep = () => setAsking((a) => (a ? { ...a, open: false } : a));

  const confirm = () => {
    if (!asking) return;
    keep();
    save(asking.day);
  };

  const closing = asking ? (closes[asking.day] ?? []) : [];

  return (
    <section id="wash-day" data-setting="wash-day" aria-labelledby="wash-day-title" className="scroll-mt-32 space-y-3 lg:scroll-mt-24">
      <h3 id="wash-day-title" className="text-sm font-medium">
        Wash day
      </h3>
      <div className="space-y-3 rounded-lg border p-5 text-sm sm:p-6">
        <p className="text-muted-foreground">Every pillow on the account is washed on this day. Pillow cases fall on the third one each month.</p>
        <fieldset aria-busy={saving} className="grid grid-cols-7 gap-1">
          <legend className="sr-only">Wash day</legend>
          {WASH_DAYS.map((d) => (
            <label key={d} className="relative">
              <input
                type="radio"
                name="wash-day"
                value={d}
                checked={chosen === d}
                onChange={() => choose(d)}
                aria-label={WEEKDAYS[d].long}
                className="peer absolute inset-0 m-0 cursor-pointer opacity-0"
              />
              <span
                aria-hidden="true"
                className={cn(
                  "grid h-11 place-items-center rounded-lg border text-[0.8rem] font-medium text-muted-foreground",
                  "peer-checked:border-[var(--brand-ink)] peer-checked:bg-[color-mix(in_srgb,var(--brand-ink)_12%,transparent)] peer-checked:font-semibold peer-checked:text-foreground",
                  "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--brand-ink)]",
                )}
              >
                {WEEKDAYS[d].short}
              </span>
            </label>
          ))}
        </fieldset>
        <p role="status" className="text-xs text-muted-foreground">
          {saving ? "Saving…" : saved ? `Saved. Every wash now falls on a ${WEEKDAYS[saved].long}.` : null}
        </p>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      <Dialog open={asking?.open ?? false} onOpenChange={(open) => (open ? undefined : keep())}>
        <DialogContent hideClose data-wash-day="confirm" data-typography-scope="app" className="sm:max-w-md">
          {asking ? (
            <>
              <DialogHeader>
                <DialogTitle className="text-lg font-semibold">{`Change your wash day to ${WEEKDAYS[asking.day].long}?`}</DialogTitle>
                <DialogDescription>
                  {closing.every((w) => w.state === "open")
                    ? `${closingNote(asking.day, closing)} Already washed? Mark ${closing.length === 1 ? "it" : "them"} done first.`
                    : closingNote(asking.day, closing)}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={keep}>
                  {`Keep ${WEEKDAYS[asking.from].long}`}
                </Button>
                <Button type="button" onClick={confirm}>
                  {`Change to ${WEEKDAYS[asking.day].long}`}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
