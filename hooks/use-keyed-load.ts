"use client";

import { useEffect, useEffectEvent, useState } from "react";

type Settled<T> = { key: string; nonce: number; data: T | null; error: string | null };

export function useKeyedLoad<T>(key: string, load: () => Promise<T>) {
  const [nonce, setNonce] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const [last, setLast] = useState<T | null>(null);
  const run = useEffectEvent(load);

  useEffect(() => {
    let cancelled = false;
    run().then(
      (data) => {
        if (cancelled) return;
        setSettled({ key, nonce, data, error: null });
        setLast(data);
      },
      (e: unknown) => {
        if (cancelled) return;
        const error = e instanceof Error ? e.message : "Failed to load";
        setSettled({ key, nonce, data: null, error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, nonce]);

  const current = settled !== null && settled.key === key && settled.nonce === nonce;
  return {
    data: current ? settled.data : null,
    error: current ? settled.error : null,
    loading: !current,
    last,
    reload: () => setNonce((n) => n + 1),
  };
}
