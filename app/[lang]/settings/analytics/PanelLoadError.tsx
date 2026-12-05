"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PanelLoadError({ what, error, onRetry }: { what: string; error: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-red-200 p-3 text-sm text-red-700 dark:border-red-900 dark:text-red-400"
    >
      <TriangleAlert className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {what} could not load: {error}
      </span>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
