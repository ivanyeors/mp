"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { markWashDone } from "@/app/[lang]/account/activity-actions";
import { Button } from "@/components/ui/button";
import type { SgDay, WashTask } from "@/lib/care/schedule";
import { cn } from "@/lib/utils";

const WASHED: Record<WashTask, string> = { sheets: "Cover sheets washed", case: "Pillow cases washed", whole: "Whole pillow washed" };

export function washDoneMessage(task: WashTask, points: number, monthPoints: number): { title: string; description?: string } {
  return {
    title: points > 0 ? `${WASHED[task]} · +${points} points` : WASHED[task],
    ...(monthPoints > 0 ? { description: `Month complete · +${monthPoints} more` } : {}),
  };
}

export function MarkDone({
  task,
  dueOn,
  what,
  primary,
  compact,
  className,
}: {
  task: WashTask;
  dueOn: SgDay;
  what: string;
  primary?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [earned, setEarned] = useState<number | null>(null);
  const done = earned !== null;
  return (
    <Button
      type="button"
      size="sm"
      variant={primary && !done ? "default" : "outline"}
      disabled={pending || done}
      aria-label={done ? `Done, ${what}` : `Mark done, ${what}`}
      className={cn("shrink-0", className)}
      data-action="mark-done"
      onClick={() =>
        start(async () => {
          const result = await markWashDone(task, dueOn);
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          const message = washDoneMessage(task, result.points, result.monthPoints);
          toast.success(message.title, message.description ? { description: message.description } : undefined);
          setEarned(result.points + result.monthPoints);
        })
      }
    >
      <Check aria-hidden="true" />
      {done ? (
        earned > 0 ? `Done · +${earned}` : "Done"
      ) : pending ? (
        "Saving…"
      ) : compact ? (
        <>
          <span className="sm:hidden">Done</span>
          <span className="max-sm:hidden">Mark done</span>
        </>
      ) : (
        "Mark done"
      )}
    </Button>
  );
}
