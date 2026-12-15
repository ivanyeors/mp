"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Choice } from "@/lib/sleepers/units";

type Result = { ok: true; points?: number } | { ok: false; error: string };

export type WhoIsThisForSave = (input: {
  orderItemId: string;
  unit: number;
  choice: { kind: "name"; name: string };
}) => Promise<Result>;

export type WhoIsThisForRemove = (input: { orderItemId: string; unit: number }) => Promise<Result>;

const textOf = (choice: Choice | null): string => (choice === null ? "" : choice.sleeperId === null ? "Me" : (choice.name ?? ""));

export function WhoIsThisFor({
  orderItemId,
  unit,
  of,
  people,
  saved,
  suggested,
  save,
  remove,
  earn = null,
}: {
  orderItemId: string;
  unit: number;
  of: number;
  people: readonly { id: string; name: string }[];
  saved: Choice | null;
  suggested: Choice | null;
  save: WhoIsThisForSave;
  remove: WhoIsThisForRemove;
  earn?: number | null;
}) {
  const [name, setName] = useState(textOf(saved ?? suggested));
  const [stored, setStored] = useState(saved ? textOf(saved) : null);
  const [error, setError] = useState<string | null>(null);
  const [earned, setEarned] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  const names = `who-${orderItemId}-${unit}`;
  const label = of > 1 ? `Who is this for? (${unit} of ${of})` : "Who is this for?";
  const typed = name.trim();

  const run = (call: () => Promise<Result>, after: (result: Extract<Result, { ok: true }>) => void) =>
    startTransition(async () => {
      setError(null);
      const result = await call();
      if (result.ok) after(result);
      else setError(result.error);
    });

  const onSave = () =>
    run(
      () => save({ orderItemId, unit, choice: { kind: "name", name: typed } }),
      (result) => {
        setStored(typed);
        if (result.points) setEarned(result.points);
      },
    );

  const onRemove = () =>
    run(
      () => remove({ orderItemId, unit }),
      () => {
        setName("");
        setStored(null);
        setEarned(null);
      },
    );

  return (
    <div className="space-y-1.5 text-sm" data-unit={unit}>
      <div className="flex flex-wrap items-center gap-2">
        {of > 1 ? (
          <span aria-hidden className="text-xs text-muted-foreground">
            {unit} of {of}
          </span>
        ) : null}
        <Input
          aria-label={label}
          placeholder="Me, Mum…"
          maxLength={80}
          list={names}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="min-w-24 flex-1 bg-background sm:max-w-xs"
        />
        <datalist id={names}>
          <option value="Me" />
          {people.map((p) => (
            <option key={p.id} value={p.name} />
          ))}
        </datalist>
        <Button type="button" size="sm" disabled={!typed || pending || typed === stored} onClick={onSave}>
          Save
        </Button>
        {stored !== null ? (
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={onRemove}>
            Remove
          </Button>
        ) : null}
      </div>
      {earned ? (
        <p role="status" className="text-xs font-medium text-primary">
          +{earned.toLocaleString("en-SG")} points
        </p>
      ) : earn && stored === null ? (
        <p className="text-xs text-muted-foreground">Save a name to earn {earn.toLocaleString("en-SG")} points.</p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
