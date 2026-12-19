"use client";

import { useEffect, useEffectEvent, useState } from "react";

export const ORDER_PAYMENT_POLL_MS = 4000;
export const FAILED_CHECKS_BEFORE_STALE = 3;

export type OrderRow = Record<string, unknown>;

export type OrderPaymentWatch = {
  row: OrderRow | null;
  checkedAt: Date | null;
  failing: boolean;
  checkNow: () => void;
};

type Seen = { id: string; row: OrderRow | null; round: number; checkedAt: Date | null; failures: number };

export function useOrderPaymentWatch(
  orderId: string | null,
  isSettled: (row: OrderRow) => boolean,
  onSettled?: (row: OrderRow) => void,
): OrderPaymentWatch {
  const [watched, setWatched] = useState(orderId);
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState<Seen | null>(null);
  if (watched !== orderId) {
    setWatched(orderId);
    setSeen(null);
  }
  const current = watched === orderId && seen?.id === orderId ? seen : null;
  const row = current?.row ?? null;
  const done = row != null && current?.round === round && isSettled(row);
  const settledNow = useEffectEvent((next: OrderRow) => isSettled(next));
  const tell = useEffectEvent((next: OrderRow) => onSettled?.(next));

  useEffect(() => {
    if (!orderId || done) return;
    let live = true;
    let told = false;
    const check = async () => {
      if (document.visibilityState === "hidden") return;
      let next: OrderRow | null = null;
      try {
        const res = await fetch(`/api/shop/orders/${encodeURIComponent(orderId)}`, { cache: "no-store" });
        const body = await res.json().catch(() => null);
        if (res.ok && body?.row && typeof body.row === "object") next = body.row as OrderRow;
      } catch {}
      if (!live) return;
      const answer = next;
      setSeen((prev) => {
        if (answer) return { id: orderId, row: answer, round, checkedAt: new Date(), failures: 0 };
        const base = prev?.id === orderId ? prev : { id: orderId, row: null, round, checkedAt: null, failures: 0 };
        return { ...base, failures: base.failures + 1 };
      });
      if (answer && !told && settledNow(answer)) {
        told = true;
        tell(answer);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    void check();
    const timer = window.setInterval(() => void check(), ORDER_PAYMENT_POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [orderId, done, round]);

  return {
    row,
    checkedAt: current?.checkedAt ?? null,
    failing: (current?.failures ?? 0) >= FAILED_CHECKS_BEFORE_STALE,
    checkNow: () => setRound((n) => n + 1),
  };
}
