"use client";

import { useState, useTransition } from "react";
import { setWashDay } from "@/app/[lang]/account/activity-actions";
import { WASH_DAYS, WEEKDAYS } from "@/lib/account-home/care";
import type { WashDay } from "@/lib/care/schedule";
import { cn } from "@/lib/utils";

export function WashDaySetting({ day }: { day: WashDay }) {
  const [chosen, setChosen] = useState<WashDay>(day);
  const [saved, setSaved] = useState<WashDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const choose = (next: WashDay) => {
    if (next === chosen || saving) return;
    const before = chosen;
    setChosen(next);
    setSaved(null);
    setError(null);
    startSaving(async () => {
      const result = await setWashDay(next);
      if (result.ok) {
        setSaved(next);
      } else {
        setChosen(before);
        setError(result.error);
      }
    });
  };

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
    </section>
  );
}
