"use client";

import { Button } from "@/components/ui/button";
import type { WaitPhase } from "@/lib/late-parts";

export const STUCK_TEXT = "This page couldn't finish loading. Check your connection, then try again.";

type Waits = { usePhase: () => WaitPhase; tellWhenStuck: () => void };

export function LateWait({ parts, opening }: { parts: Waits; opening: string }) {
  const phase = parts.usePhase();
  return (
    <div role={phase === "stuck" ? "alert" : "status"} className="flex flex-col items-center gap-4 text-center">
      <p className="text-sm text-muted-foreground">{phase === "opening" ? opening : STUCK_TEXT}</p>
      {phase === "opening" ? null : (
        <Button type="button" onClick={parts.tellWhenStuck} disabled={phase === "trying"}>
          {phase === "trying" ? "Trying…" : "Try again"}
        </Button>
      )}
    </div>
  );
}

export function LatePage({ parts }: { parts: Waits }) {
  return (
    <div className="flex min-h-dvh items-center justify-center px-6">
      <LateWait parts={parts} opening="Opening this page…" />
    </div>
  );
}
