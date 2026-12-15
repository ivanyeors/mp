"use client";

import { useEffect, useState } from "react";

const POLL_MS = 5000;

export function useCardAuthorised(resultId: string | null, token: string | null): boolean {
  const [authorisedId, setAuthorisedId] = useState<string | null>(null);
  const authorised = resultId != null && authorisedId === resultId;

  useEffect(() => {
    if (!resultId || authorised) return;
    let live = true;
    const check = async () => {
      try {
        const qs = token ? `?token=${encodeURIComponent(token)}` : "";
        const res = await fetch(`/api/results/${encodeURIComponent(resultId)}${qs}`, { cache: "no-store" });
        const body = await res.json().catch(() => null);
        if (live && res.ok && body?.result?.payment_intent_id) setAuthorisedId(resultId);
      } catch {}
    };
    const timer = window.setInterval(() => void check(), POLL_MS);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [resultId, token, authorised]);

  return authorised;
}
