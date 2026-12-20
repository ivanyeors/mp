"use client";

import { useEffect, useState } from "react";

import { EMPTY_PAID_HOW, paidHowFromDraft, type PaidHowDraft } from "@/components/settings/paid-how-fields";
import { useMatchingStripePayments, type MatchingStripePayments } from "@/hooks/use-matching-stripe-payments";
import type { PaidInStoreInput, PaidInStoreQuote } from "@/lib/staff-orders/dropped-paid-in-store";

export type PaidInStoreQuoteState =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; quote: PaidInStoreQuote }
  | { state: "refused"; error: string };

export type PaidInStoreDraft = { studioId: string; how: PaidHowDraft; noReceipt: boolean };

export type PaidInStore = {
  quote: PaidInStoreQuoteState;
  stripe: MatchingStripePayments;
  draft: PaidInStoreDraft;
  studioId: string | null;
  setDraft: (next: PaidInStoreDraft) => void;
  input: PaidInStoreInput | null;
};

type Loaded = { key: string; answer: PaidInStoreQuoteState };

const OFFLINE = "Couldn't price it. Check your connection and try again.";

const EMPTY: PaidInStoreDraft = { studioId: "", how: EMPTY_PAID_HOW, noReceipt: false };

function usePaidInStoreQuote(resultId: string, wanted: boolean): PaidInStoreQuoteState {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = wanted ? resultId : null;

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    (async () => {
      let answer: PaidInStoreQuoteState = { state: "refused", error: OFFLINE };
      try {
        const res = await fetch(`/api/results/${encodeURIComponent(key)}/paid-in-store`, { cache: "no-store" });
        const json = await res.json().catch(() => null);
        answer =
          res.ok && typeof json?.total === "number"
            ? { state: "ready", quote: json as PaidInStoreQuote }
            : { state: "refused", error: typeof json?.error === "string" ? json.error : "Couldn't price it." };
      } catch {}
      if (!cancelled) setLoaded({ key, answer });
    })();
    return () => {
      cancelled = true;
    };
  }, [key]);

  if (key === null) return { state: "idle" };
  return loaded && loaded.key === key ? loaded.answer : { state: "loading" };
}

export function usePaidInStore(resultId: string, wanted: boolean): PaidInStore {
  const quote = usePaidInStoreQuote(resultId, wanted);
  const ready = quote.state === "ready" ? quote.quote : null;
  const stripe = useMatchingStripePayments(ready ? ready.total : null);
  const [draft, setDraft] = useState<PaidInStoreDraft>(EMPTY);
  const studioId = ready ? (ready.studios.some((s) => s.id === draft.studioId) ? draft.studioId : ready.studioId) : null;
  const paid = ready ? paidHowFromDraft(draft.how, stripe.payments) : null;
  return {
    quote,
    stripe,
    draft,
    studioId,
    setDraft,
    input: ready && studioId && paid ? { studioId, paid, sendReceipt: !draft.noReceipt, total: ready.total } : null,
  };
}
