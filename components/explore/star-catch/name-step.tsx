"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { StarCatchSnapshot } from "@/lib/star-catch/store";

import { COPY } from "./copy";

type Stage = Extract<StarCatchSnapshot, { phase: "name" }>;

const focusNow = (el: HTMLElement | null) => el?.focus();

export function shownAs(first: string, last: string): string | null {
  const f = [...first.trim().replace(/\s+/g, " ")].slice(0, 16).join("").trim();
  if (!f) return null;
  const l = [...last.trim()][0]?.toUpperCase() ?? "";
  return l ? `${f} ${l}.` : f;
}

export function NameStep({ stage, onSave, onSkip }: { stage: Stage; onSave(first: string, last: string): void; onSkip(): void }) {
  const firstId = useId();
  const lastId = useId();
  const errorId = useId();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const preview = shownAs(first, last);
  const error = stage.failed === "invalid" ? COPY.name.invalid : stage.failed === "failed" ? COPY.name.failed : null;
  return (
    <form
      className="flex flex-col gap-4"
      data-part="name"
      onSubmit={(e) => {
        e.preventDefault();
        if (!stage.saving && first.trim()) onSave(first, last);
      }}
    >
      <DialogHeader className="text-left">
        <DialogTitle data-slot="dialog-title" tabIndex={-1} className="text-xl font-semibold outline-none" ref={focusNow}>
          {COPY.name.title}
        </DialogTitle>
        <DialogDescription>{COPY.name.body}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={firstId}>{COPY.name.first}</Label>
        <Input
          id={firstId}
          name="given-name"
          autoComplete="given-name"
          value={first}
          onChange={(e) => setFirst(e.target.value)}
          aria-invalid={stage.failed === "invalid" || undefined}
          aria-describedby={error ? errorId : undefined}
          className="h-11"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={lastId}>{COPY.name.last}</Label>
        <Input
          id={lastId}
          name="family-name"
          autoComplete="family-name"
          value={last}
          onChange={(e) => setLast(e.target.value)}
          aria-invalid={stage.failed === "invalid" || undefined}
          aria-describedby={error ? errorId : undefined}
          className="h-11"
        />
      </div>
      <p className="min-h-5 min-w-0 truncate text-sm text-muted-foreground" data-part="shown" aria-live="polite">
        {preview ? (
          <>
            {COPY.name.shown} <bdi>{preview}</bdi>
          </>
        ) : null}
      </p>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive" data-part="name-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <Button type="submit" size="lg" className="min-h-11" aria-disabled={stage.saving || !first.trim() || undefined}>
          {stage.saving ? <Loader2 aria-hidden="true" className="mr-2 size-4 animate-spin motion-reduce:animate-none" /> : null}
          {COPY.name.save}
        </Button>
        <button
          type="button"
          onClick={onSkip}
          data-action="skip"
          className="min-h-11 rounded-md px-1 text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          {COPY.name.skip}
        </button>
      </div>
    </form>
  );
}
