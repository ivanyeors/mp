"use client";

import { useState, useTransition } from "react";
import { Check, Clock, Copy, ExternalLink, Star } from "lucide-react";
import { claimGoogleReview } from "@/app/[lang]/account/activity-actions";
import { Button } from "@/components/ui/button";
import { PointsBadge } from "./tile";

const BUTTON = "max-lg:min-h-11 max-lg:w-full";

export function GoogleStepCard({
  headingId,
  forLine,
  points,
  text,
  url,
  claimed,
}: {
  headingId: string;
  forLine: string;
  points: number;
  text: string | null;
  url: string;
  claimed: boolean;
}) {
  const [posted, setPosted] = useState(false);
  const [copy, setCopy] = useState<"copied" | "failed" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, startTransition] = useTransition();

  if (claimed || posted) {
    return (
      <div role="status" data-google-step="claimed" className="flex items-start gap-3 rounded-xl border bg-muted/40 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300" aria-hidden="true">
          <Clock className="size-4" />
        </span>
        <div className="min-w-0 text-sm">
          <p className="font-medium">
            {points > 0 ? "Thanks. Points land once our team finds it on Google." : "Thanks for sharing your review on Google."}
          </p>
          <p className="mt-1 text-muted-foreground">
            We look for your review on the studio&apos;s Google Maps page, usually within a week. Nothing else to do.
          </p>
        </div>
      </div>
    );
  }

  const copyReview = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  };

  const claim = () =>
    startTransition(async () => {
      setError(null);
      const result = await claimGoogleReview();
      if (result.ok) setPosted(true);
      else setError(result.error);
    });

  return (
    <section aria-labelledby={headingId} data-google-step="offer" className="rounded-xl border bg-muted/40 p-4">
      <p className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground max-lg:hidden">
        <Star className="size-3.5" aria-hidden="true" />
        {forLine}
      </p>
      <div className="flex items-center gap-3">
        <h3 id={headingId} className="font-semibold">
          Share it on Google too
        </h3>
        {points > 0 ? <PointsBadge points={points} className="ml-auto" /> : null}
      </div>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Your review helps people find the studio on Google Maps. Paste it there as it is, or write it your own way.
      </p>
      <div className="mt-3 flex flex-col gap-2 lg:flex-row lg:flex-wrap">
        {text ? (
          <Button type="button" variant="outline" size="sm" className={BUTTON} onClick={() => void copyReview()}>
            {copy === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copy === "copied" ? "Copied" : "Copy my review"}
          </Button>
        ) : null}
        <Button asChild variant="outline" size="sm" className={BUTTON}>
          <a href={url} target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden="true" />
            Open Google Maps
          </a>
        </Button>
        <Button type="button" variant="outline" size="sm" className={BUTTON} disabled={sending} onClick={claim}>
          <Check aria-hidden="true" />
          I&apos;ve posted it
        </Button>
      </div>
      {copy === "failed" && text ? (
        <div className="mt-3 space-y-1 text-sm">
          <p role="alert" className="text-muted-foreground">
            Could not copy it. Select your review here and copy it.
          </p>
          <p className="select-all whitespace-pre-line rounded-lg border bg-background p-3">{text}</p>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {points > 0 ? (
        <p className="mt-2.5 text-xs text-muted-foreground">
          {`+${points.toLocaleString("en-SG")} once our team finds it on Google, whatever the stars. One Google review per account.`}
        </p>
      ) : null}
    </section>
  );
}
