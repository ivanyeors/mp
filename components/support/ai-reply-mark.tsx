"use client";

import { useState } from "react";
import { Loader2, ThumbsDown } from "lucide-react";
import type { AiCustomerMark } from "@/lib/support/chat";

export const MARK_FOLLOW_UP = "Thanks. Want the team to take a look?";
export const MARK_THANKS = "Thanks for telling us.";

export function AiReplyMark({
  messageId,
  mark,
  onMark,
}: {
  messageId: string;
  mark: AiCustomerMark;
  onMark: (messageId: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (mark === "unhelpful") {
    return (
      <p role="status" className="mt-1 inline-flex items-center gap-1 pl-1 text-[11px] text-slate-400">
        <ThumbsDown className="size-3" aria-hidden="true" /> Marked not helpful
      </p>
    );
  }
  const press = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await onMark(messageId);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-0.5 flex items-center gap-2 pl-1">
      <button
        type="button"
        onClick={() => void press()}
        disabled={busy}
        aria-label="Not helpful: mark this AI reply"
        className="inline-flex min-h-8 items-center gap-1 rounded-full px-1.5 text-[11px] text-slate-400 transition-colors hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1f74e0]/50 disabled:opacity-60 max-md:min-h-11 dark:hover:text-slate-200"
      >
        {busy ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : <ThumbsDown className="size-3" aria-hidden="true" />}
        Not helpful
      </button>
      {failed ? <span className="text-[11px] text-rose-500">Not saved. Try again.</span> : null}
    </div>
  );
}

export function firstMarkedIndex(messages: { aiMark?: AiCustomerMark }[]): number {
  return messages.findIndex((m) => m.aiMark === "unhelpful");
}
