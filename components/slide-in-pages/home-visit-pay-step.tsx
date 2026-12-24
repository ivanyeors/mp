"use client";

import { useMemo, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { CalendarClock, Check, Loader2, Lock, MapPin, Timer } from "lucide-react";
import type { StripeCheckoutElementsSdkOptions } from "@stripe/stripe-js";
import {
  CheckoutElementsProvider,
  PaymentElement,
  useCheckoutElements,
  type PaymentElementProps,
} from "@stripe/react-stripe-js/checkout";

import { Button } from "@/components/ui/button";
import { useOnLeave } from "@/hooks/use-on-leave";
import { useOncePerKey } from "@/hooks/use-once-per-key";
import { useReloadOnBackCache } from "@/hooks/use-reload-on-back-cache";
import { useSecondsLeft } from "@/hooks/use-seconds-left";
import { releaseHomeVisitNow, releaseHomeVisitOnLeave } from "@/lib/appointments/release-hold";
import type { Messages } from "@/lib/i18n/messages/types";
import { stripeJs } from "@/lib/stripe/browser";
import { ELEMENTS_FONTS, elementsAppearance } from "@/lib/stripe/elements-look";
import { cn } from "@/lib/utils";

export type PayStepExit = "back" | "expired" | "failed";

export interface HomeVisitPayStepProps {
  clientSecret: string;
  orderId: string;
  deadlineMs: number;
  when: string;
  address: string;
  people: string;
  feeLabel: string;
  copy: Messages["slides"]["bookAppointment"]["flow"]["homeVisit"];
  onExit: (why: PayStepExit) => void;
}

const PAYMENT_OPTIONS: PaymentElementProps["options"] = {
  layout: { type: "accordion", defaultCollapsed: false, radios: "always", spacedAccordionItems: false },
};

const LAST_MINUTES_S = 120;

const bringIntoView = (node: HTMLElement | null) => node?.scrollIntoView({ block: "start" });

export function clockLabel(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default function HomeVisitPayStep(props: HomeVisitPayStepProps) {
  const { resolvedTheme } = useTheme();
  const [dark] = useState(() => resolvedTheme === "dark");
  const options = useMemo<StripeCheckoutElementsSdkOptions>(
    () => ({
      clientSecret: props.clientSecret,
      elementsOptions: { appearance: elementsAppearance(dark), ...ELEMENTS_FONTS },
    }),
    [props.clientSecret, dark],
  );

  return (
    <CheckoutElementsProvider stripe={stripeJs()} options={options}>
      <PayStep {...props} />
    </CheckoutElementsProvider>
  );
}

function PayStep({ orderId, deadlineMs, when, address, people, feeLabel, copy, onExit }: HomeVisitPayStepProps) {
  const t = copy.pay;
  const state = useCheckoutElements();
  const seconds = useSecondsLeft(deadlineMs);
  const [paying, setPaying] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [expired, setExpired] = useState(false);
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const settled = useRef(false);

  const checkout = state.type === "success" ? state.checkout : null;
  const failed = state.type === "error";

  useReloadOnBackCache();

  useOnLeave(() => {
    if (settled.current || busy.current) return;
    settled.current = true;
    releaseHomeVisitOnLeave(orderId);
  });

  useOncePerKey(seconds === 0 && !paying && !leaving ? orderId : null, async () => {
    if (settled.current) return;
    settled.current = true;
    if ((await releaseHomeVisitNow(orderId)) === "paid") {
      setPaid(true);
      return;
    }
    setExpired(true);
  });

  async function pay() {
    if (!checkout || paying || seconds === 0) return;
    busy.current = true;
    setPaying(true);
    setError(null);
    const failure = await checkout
      .confirm()
      .then((result) => (result.type === "error" ? result.error.message : null))
      .catch(() => t.payFailed);
    if (failure === null) return;
    setError(failure);
    busy.current = false;
    setPaying(false);
  }

  async function leave(why: PayStepExit) {
    if (paying || leaving) return;
    setLeaving(true);
    setError(null);
    if (!settled.current) {
      settled.current = true;
      const released = await releaseHomeVisitNow(orderId);
      if (released === "paid") {
        setPaid(true);
        return;
      }
      if (released === "failed") {
        settled.current = false;
        setLeaving(false);
        setError(t.backFailed);
        return;
      }
    }
    onExit(why);
  }

  if (paid) {
    return (
      <section ref={bringIntoView} role="status" className="flex flex-1 scroll-mt-24 flex-col items-center justify-center gap-3 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Check className="size-6" aria-hidden />
        </div>
        <h2 className="text-lg font-semibold">{t.paidTitle}</h2>
        <p className="max-w-sm text-sm text-muted-foreground">{t.paidBody}</p>
      </section>
    );
  }

  if (expired) {
    return (
      <section ref={bringIntoView} role="alert" className="flex flex-1 scroll-mt-24 flex-col items-center justify-center gap-3 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Timer className="size-6" aria-hidden />
        </div>
        <h2 className="text-lg font-semibold">{t.expiredTitle}</h2>
        <p className="max-w-sm text-sm text-muted-foreground">{t.expiredBody}</p>
        <Button type="button" className="mt-2" onClick={() => onExit("expired")}>
          {t.pickAgain}
        </Button>
      </section>
    );
  }

  return (
    <section ref={bringIntoView} className="flex scroll-mt-24 flex-col gap-5" aria-labelledby="home-visit-pay-title">
      <h2 id="home-visit-pay-title" className="text-lg font-semibold">
        {t.title}
      </h2>

      <div
        className={cn(
          "flex flex-col gap-1 rounded-lg border p-4",
          seconds <= LAST_MINUTES_S ? "border-destructive/50 bg-destructive/10" : "bg-muted/40",
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-sm font-medium">
            <Timer className="size-4" aria-hidden />
            {t.timeLeft}
          </span>
          <span
            role="timer"
            aria-label={t.timeLeft}
            data-testid="home-visit-pay-clock"
            className="text-2xl font-semibold tabular-nums"
          >
            {clockLabel(seconds)}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          {t.timeHint} {t.leaveHint}
        </p>
      </div>

      <dl className="flex flex-col gap-2 rounded-lg border p-4 text-sm">
        <div className="flex items-start gap-2">
          <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <dd>
            {when} · {people}
          </dd>
        </div>
        <div className="flex items-start gap-2">
          <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <dd className="break-words">{address}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 border-t pt-2 font-medium">
          <dt>{t.feeLabel}</dt>
          <dd>{feeLabel}</dd>
        </div>
        <p className="text-muted-foreground">{copy.noRefund}</p>
      </dl>

      {failed ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {t.loadFailed}
        </div>
      ) : state.type === "loading" ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label={t.loading}>
          <div className="h-12 animate-pulse rounded-[10px] bg-muted" />
          <div className="h-40 animate-pulse rounded-[10px] bg-muted" />
        </div>
      ) : (
        <PaymentElement options={PAYMENT_OPTIONS} />
      )}

      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {error}
        </div>
      ) : null}

      {failed ? (
        <Button type="button" size="lg" className="w-full" disabled={leaving} onClick={() => leave("failed")}>
          {t.tryAgain}
        </Button>
      ) : (
        <Button type="button" size="lg" className="w-full" disabled={!checkout || paying || leaving} onClick={pay}>
          {paying || !checkout ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {paying ? t.paying : t.loading}
            </>
          ) : (
            <>
              <Lock className="size-4" aria-hidden />
              {t.payButton.replace("{fee}", feeLabel)}
            </>
          )}
        </Button>
      )}
      {failed ? null : (
        <Button type="button" variant="ghost" disabled={paying || leaving} onClick={() => leave("back")}>
          {t.back}
        </Button>
      )}
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Lock className="mt-0.5 size-3 shrink-0" aria-hidden />
        {t.secure}
      </p>
    </section>
  );
}
