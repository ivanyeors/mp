"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Coins, Loader2, UserX } from "lucide-react";

import { LoginForm } from "@/components/auth/login-form";
import { Button } from "@/components/ui/button";
import { formatDollars, pointsToDollars } from "@/lib/points/value";
import type { Messages } from "@/lib/i18n/messages/types";
import type { PayPointsView } from "@/lib/staff-orders/points";

type PointsCopy = Messages["pay"]["points"];

const money = (points: number) => formatDollars(pointsToDollars(points));

const fill = (s: string, values: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? `{${k}}`);

export function PointsCard({
  view,
  token,
  nextPath,
  t,
}: {
  view: PayPointsView;
  token: string;
  nextPath: string;
  t: PointsCopy;
}) {
  const router = useRouter();
  const [signingIn, setSigningIn] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (method: "POST" | "DELETE", points?: number) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/pay/${token}/points`, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(points ? { body: JSON.stringify({ points }) } : {}),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(typeof json?.error === "string" ? json.error : t.error);
        setBusy(false);
        return;
      }
      router.refresh();
    } catch {
      setError(t.error);
    }
    setBusy(false);
  };

  if (view.kind === "none" || skipped) return null;

  const count = (n: number) => n.toLocaleString("en-SG");
  const errorLine = error ? (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null;

  if (view.kind === "removed") {
    return <p className="text-sm text-muted-foreground">{t.removedBody}</p>;
  }

  if (view.kind === "applied") {
    return (
      <section className="space-y-2 rounded-xl border p-4 text-sm" data-pay-points="applied">
        <p className="flex items-center gap-2 font-medium">
          <Coins className="h-4 w-4 text-muted-foreground" aria-hidden />
          {fill(t.appliedBody, { points: count(view.points), amount: money(view.points) })}
        </p>
        <p className="text-xs text-muted-foreground">{t.notRefunded}</p>
        {view.canRemove ? (
          <Button type="button" variant="outline" className="min-h-11 w-full" disabled={busy} onClick={() => void send("DELETE")}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {busy ? t.removing : t.remove}
          </Button>
        ) : null}
        {errorLine}
      </section>
    );
  }

  if (view.kind === "otherAccount") {
    return (
      <section className="flex gap-3 rounded-xl border p-4 text-sm" data-pay-points="other-account">
        <UserX className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="space-y-1">
          <p className="font-medium">{t.otherAccountTitle}</p>
          <p className="text-muted-foreground">{t.otherAccountBody}</p>
        </div>
      </section>
    );
  }

  if (view.kind === "offer") {
    return (
      <section className="space-y-3 rounded-xl border p-4 text-sm" data-pay-points="offer">
        <div className="space-y-1">
          <p className="flex items-center gap-2 font-medium">
            <Coins className="h-4 w-4 text-muted-foreground" aria-hidden />
            {t.offerTitle}
          </p>
          <p className="text-muted-foreground">
            {fill(t.offerBody, {
              available: `${count(view.available)} (${money(view.available)})`,
              points: count(view.points),
              amount: money(view.points),
            })}
          </p>
          <p className="text-xs text-muted-foreground">{t.notRefunded}</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" className="min-h-11" disabled={busy} onClick={() => void send("POST", view.points)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {busy ? t.applying : fill(t.apply, { points: count(view.points) })}
          </Button>
          <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => setSkipped(true)}>
            {t.skip}
          </Button>
        </div>
        {errorLine}
      </section>
    );
  }

  return (
    <section className="space-y-3 rounded-xl border p-4 text-sm" data-pay-points="sign-in">
      <div className="space-y-1">
        <p className="flex items-center gap-2 font-medium">
          <Coins className="h-4 w-4 text-muted-foreground" aria-hidden />
          {t.signInTitle}
        </p>
        <p className="text-muted-foreground">{fill(t.signInBody, { email: view.email })}</p>
      </div>
      {signingIn ? (
        <LoginForm nextPath={nextPath} initialEmail={view.email} consentBox={false} />
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" className="min-h-11" onClick={() => setSigningIn(true)}>
            {t.signIn}
          </Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setSkipped(true)}>
            {t.skip}
          </Button>
        </div>
      )}
    </section>
  );
}
