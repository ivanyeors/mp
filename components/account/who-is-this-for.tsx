"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Choice } from "@/lib/sleepers/units";

type Result = { ok: true; points?: number } | { ok: false; error: string };

export type WhoIsThisForSave = (input: {
  orderItemId: string;
  unit: number;
  choice: { kind: "me" } | { kind: "person"; sleeperId: string } | { kind: "name"; name: string };
}) => Promise<Result>;

export type WhoIsThisForRemove = (input: { orderItemId: string; unit: number }) => Promise<Result>;

const NEW = "new";
const ME = "me";

const keyOf = (choice: Choice | null): string => (choice === null ? "" : choice.sleeperId === null ? ME : choice.sleeperId);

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
  const [editing, setEditing] = useState(saved === null);
  const [picked, setPicked] = useState(keyOf(saved ?? suggested));
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [earned, setEarned] = useState<number | null>(null);
  const [paid, setPaid] = useState(false);
  const offer = paid ? null : earn;
  const [pending, startTransition] = useTransition();
  const group = `who-${orderItemId}-${unit}`;
  const which = of > 1 ? ` (${unit} of ${of})` : "";

  const run = (call: () => Promise<Result>, after: (result: Extract<Result, { ok: true }>) => void) =>
    startTransition(async () => {
      setError(null);
      const result = await call();
      if (result.ok) after(result);
      else setError(result.error);
    });

  const onSave = () => {
    if (!picked) return;
    const choice =
      picked === ME
        ? ({ kind: "me" } as const)
        : picked === NEW
          ? ({ kind: "name", name: newName } as const)
          : ({ kind: "person", sleeperId: picked } as const);
    run(
      () => save({ orderItemId, unit, choice }),
      (result) => {
        setEditing(false);
        setNewName("");
        if (result.points) {
          setEarned(result.points);
          setPaid(true);
        }
      },
    );
  };

  const onRemove = () =>
    run(
      () => remove({ orderItemId, unit }),
      () => {
        setPicked("");
        setEditing(true);
        setEarned(null);
      },
    );

  if (saved && !editing) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm" data-unit={unit}>
        <p>
          For <span className="font-medium">{saved.sleeperId === null ? "you" : (saved.name ?? "someone else")}</span>
          {which ? <span className="text-muted-foreground">{which}</span> : null}
          {earned ? <span className="ml-2 text-xs font-medium text-primary">+{earned.toLocaleString("en-SG")} points</span> : null}
        </p>
        <div className="flex gap-1">
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setEditing(true)}>
            Change
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={onRemove}>
            Remove
          </Button>
        </div>
        {error ? (
          <p role="alert" className="w-full text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  const options = [{ key: ME, label: "Me" }, ...people.map((p) => ({ key: p.id, label: p.name })), { key: NEW, label: "Someone else" }];

  return (
    <fieldset className="space-y-3 rounded-md border bg-muted/30 p-3 text-sm" data-unit={unit}>
      <legend className="sr-only">Who is this for?{which}</legend>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p aria-hidden className="font-medium">
          Who is this for?{which ? <span className="font-normal text-muted-foreground">{which}</span> : null}
        </p>
        {offer ? <p className="text-xs font-medium text-primary">Earn {offer.toLocaleString("en-SG")} points</p> : null}
      </div>
      {!saved && suggested ? (
        <p className="text-xs text-muted-foreground">We filled this in for you. Save to confirm it.</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.key}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border bg-background px-3 py-1.5 has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50 md:min-h-9"
          >
            <input
              type="radio"
              name={group}
              value={o.key}
              checked={picked === o.key}
              onChange={() => setPicked(o.key)}
              className="accent-primary"
            />
            <span className="max-w-48 truncate">{o.label}</span>
          </label>
        ))}
      </div>
      {picked === NEW ? (
        <Input
          aria-label="Name or nickname"
          placeholder="Name or nickname"
          maxLength={80}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          className="max-w-xs bg-background"
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={!picked || pending || (picked === NEW && !newName.trim())} onClick={onSave}>
          Save
        </Button>
        {saved ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => {
              setPicked(keyOf(saved));
              setEditing(false);
            }}
          >
            Cancel
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
