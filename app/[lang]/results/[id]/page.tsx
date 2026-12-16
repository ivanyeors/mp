"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams, usePathname, useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LoginForm } from "@/components/auth/login-form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isAwaitingCard } from "@/lib/results/awaiting-card";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { trackGaEventOnce } from "@/lib/analytics/ga-events";
import {
  DROP_OFF_REASON_LABEL,
  DROP_OFF_TEXT_MAX,
  TEXT_REASONS,
  shuffledReasons,
  type DropOffReason,
} from "@/lib/analytics/drop-off/reasons";
import { Textarea } from "@/components/ui/textarea";
import { clearPairedHandoff } from "@/lib/configurator/paired-mbolster";

type BuildSummary = {
  fillingTemplateName: string | null;
  fillingSummary: string[];
  preferences: string[];
  addons: string[];
  pricing: {
    subtotal: number;
    services?: Array<{ label: string; amount: number }>;
    discount?: { code: string; amount: number };
    shipping: number;
    tax: number;
    total: number;
  } | null;
};

type ResultPublic = {
  id: string;
  status: string | null;
  product_type: string | null;
  suggested_size: string | null;
  suggested_tier: string | null;
  suggested_length: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  preference_lines: unknown;
  addon_lines: unknown;
  shipping_method: string | null;
  authorized_amount: number | null;
  final_amount: number | null;
  currency: string | null;
  payment_intent_id: string | null;
  customer_email: string | null;
  is_pre_order?: boolean | null;
  needs_finish?: boolean;
  collect_at?: string | null;
  build: BuildSummary | null;
  referenceImages?: { id: string; signedUrl: string }[];
  paired?: { role: "anchor" | "companion"; partner: PairedPartner } | null;
};

type PairedPartner = {
  id: string;
  status: string | null;
  product_type: string | null;
  suggested_size: string | null;
  suggested_tier: string | null;
  suggested_length: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  authorized_amount: number | null;
  final_amount: number | null;
  build: BuildSummary | null;
};

const PAIR_LIVE = new Set(["held", "assigned", "accepted", "captured"]);

const PARTNER_STATUS: Record<string, string> = {
  held: "Being built",
  assigned: "Ready",
  accepted: "Accepted",
  captured: "In production",
  declined: "Removed",
  cancelled: "Cancelled",
  expired: "Expired",
};

type ResultListRow = {
  id: string;
  status: string | null;
  suggested_size: string | null;
  suggested_tier: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  authorized_amount: number | null;
  final_amount: number | null;
  currency: string | null;
  access_token: string | null;
  created_at: string;
};

const JOURNEY_STEPS = [
  { id: "submitted", label: "Submitted" },
  { id: "review", label: "Operator review" },
  { id: "decide", label: "Your decision" },
  { id: "production", label: "In production" },
] as const;

const STATUS_COPY: Record<string, { title: string; body: string }> = {
  held: {
    title: "Pending review",
    body: "We’re reviewing your measurements. You’ll be able to accept or decline the final build soon.",
  },
  assigned: {
    title: "Ready for your decision",
    body: "Your final build is ready to accept or decline.",
  },
  accepted: {
    title: "Accepted",
    body: "Payment is being captured and production will start.",
  },
  declined: {
    title: "Declined",
    body: "Your hold was released. Start a new customisation anytime.",
  },
  expired: {
    title: "Expired",
    body: "This review window expired and the hold was released.",
  },
  captured: {
    title: "In production",
    body: "Payment captured — we’re making your pillow.",
  },
};

const NO_HOLD_COPY: Record<string, { title: string; body: string }> = {
  held: {
    title: "Measurements received",
    body: "Thanks — your measurements are with our team and we’re making your build now. We’ll email you when it’s ready, with the final price.",
  },
  expired: {
    title: "Expired",
    body: "This customisation was not completed in time, and nothing was charged. Start a new one anytime.",
  },
  assigned: {
    title: "Ready — payment due",
    body: "Your final build is ready. Review it below and pay to confirm your order. Nothing is charged until you do.",
  },
};

const AWAITING_CARD_COPY = {
  title: "One step left: reserve with your card",
  body: "Your customisation is saved. Authorise your card to send it to our team. This only reserves the amount, and nothing is charged until you accept the final build.",
};

const NEEDS_FINISH_COPY = {
  title: "Ready — choose your finish",
  body: "Our team has built your fillings. Choose your cover, case and shipping to see your final price. Nothing is charged until you pay.",
};

function journeyIndex(status: string): number {
  switch (status) {
    case "held":
      return 1;
    case "assigned":
      return 2;
    case "accepted":
    case "captured":
      return 3;
    case "declined":
    case "expired":
      return 1;
    default:
      return 0;
  }
}

function statusTitle(status: string | null): string {
  if (!status) return "Unknown";
  return STATUS_COPY[status]?.title ?? status;
}

function ResultStatusPage() {
  const params = useParams<{ id: string; lang?: string }>();
  const searchParams = useSearchParams();
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
  const id = params.id;
  const token = searchParams.get("token");
  const sessionId = searchParams.get("session_id");

  const [result, setResult] = useState<ResultPublic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [myResults, setMyResults] = useState<ResultListRow[]>([]);
  const [acting, setActing] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineOrder] = useState(() => shuffledReasons("quote_decline"));
  const [declineReason, setDeclineReason] = useState<DropOffReason | null>(null);
  const [declineText, setDeclineText] = useState("");
  const [removeOpen, setRemoveOpen] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const topupSessionId = searchParams.get("topup_session_id");

  const pairedRole = result?.paired?.role ?? null;
  const companion =
    pairedRole === "anchor" && result?.paired && PAIR_LIVE.has(result.paired.partner.status ?? "")
      ? result.paired.partner
      : null;
  const companionPending = companion?.status === "held";
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const pairAuthorized =
    result?.authorized_amount != null
      ? round2(
          Number(result.authorized_amount) +
            Number(pairedRole === "anchor" ? (result.paired?.partner.authorized_amount ?? 0) : 0),
        )
      : null;
  const companionFinal = companion?.final_amount != null ? Number(companion.final_amount) : null;
  const pairFinal =
    result?.final_amount != null ? round2(Number(result.final_amount) + (companionFinal ?? 0)) : null;
  const amount =
    result?.status === "held" || result?.final_amount == null
      ? (pairedRole === "anchor" ? pairAuthorized : null) ?? result?.authorized_amount
      : pairFinal;

  const readResult = async (): Promise<ResultPublic | null> => {
    const qs = new URLSearchParams();
    if (token) qs.set("token", token);
    if (sessionId) qs.set("session_id", sessionId);
    const res = await fetch(`/api/results/${id}?${qs.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? "Failed to load");
    return data.result;
  };
  const reloadResult = async () => setResult(await readResult());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const loaded = await readResult();
        if (!cancelled) setResult(loaded);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, token, sessionId]);

  const authoriseCard = async () => {
    setActing(true);
    setError(null);
    try {
      const res = await fetch(`/api/results/${id}/card-hold`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(token ? { token } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.checkoutUrl) throw new Error(data.error ?? "We couldn't open the card page. Please try again.");
      window.location.href = data.checkoutUrl as string;
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn't open the card page. Please try again.");
      setActing(false);
    }
  };

  const accept = async (topupSession?: string | null) => {
    setActing(true);
    setActionMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/results/${id}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(token ? { token } : {}),
          ...(topupSession ? { topupSessionId: topupSession } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Accept failed");
      if (data.needsTopUp && data.checkoutUrl) {
        window.location.href = data.checkoutUrl as string;
        return;
      }
      const value = amount;
      if (typeof value === "number") {
        const transactionId = data.orderNumber ? String(data.orderNumber) : `result-${id}`;
        trackGaEventOnce(`purchase:${transactionId}`, {
          name: "purchase",
          params: {
            transaction_id: transactionId,
            value,
            currency: result?.currency ?? "SGD",
            items: [
              {
                item_id: `result-${result?.product_type ?? "custom"}`,
                item_name: result?.product_type === "bolster" ? "Custom bolster" : "Custom pillow",
                price: value,
                quantity: 1,
              },
            ],
          },
        });
      }
      setActionMessage(
        data.orderNumber
          ? `Payment captured. Order ${data.orderNumber} is in production.`
          : "Payment captured. Your order is in production.",
      );
      await reloadResult();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Accept failed");
    } finally {
      setActing(false);
    }
  };

  const removeCompanion = async () => {
    if (!companion) return;
    setActing(true);
    setActionMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/results/${companion.id}/decline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(token ? { token } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not remove the Mbolster");
      setRemoveOpen(false);
      setActionMessage("Mbolster removed. You will not be charged for it.");
      await reloadResult();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove the Mbolster");
    } finally {
      setActing(false);
    }
  };

  const decline = async () => {
    setActing(true);
    setActionMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/results/${id}/decline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(token ? { token } : {}),
          ...(declineReason
            ? {
                reason: {
                  reason: declineReason,
                  text: TEXT_REASONS.includes(declineReason) ? declineText.trim() || null : null,
                },
              }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Decline failed");
      setDeclineOpen(false);
      setActionMessage("Hold released. Start a new customisation anytime.");
      await reloadResult();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Decline failed");
    } finally {
      setActing(false);
    }
  };

  const reorder = async () => {
    setActing(true);
    setActionMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/results/${id}/reorder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(token ? { token } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not rebuild this order");
      const qs = new URLSearchParams({ token: data.accessToken as string });
      if (data.priceChanged) qs.set("repriced", "1");
      router.push(
        withLocale(`/results/${encodeURIComponent(data.resultId as string)}?${qs}`, locale),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not rebuild this order");
      setActing(false);
    }
  };

  useEffect(() => {
    if (!sessionId) return;
    try {
      clearPairedHandoff(window.sessionStorage);
    } catch {}
  }, [sessionId]);

  const topupStarted = useRef(false);
  useEffect(() => {
    if (!topupSessionId || loading || !result || result.status !== "assigned") return;
    if (topupStarted.current) return;
    topupStarted.current = true;
    void accept(topupSessionId);
  }, [topupSessionId, loading, result?.status]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    supabase.auth.getUser().then(({ data }) => {
      setSignedIn(Boolean(data.user));
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session?.user));
      setAuthReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!signedIn) {
      setMyResults([]);
      return;
    }
    let cancelled = false;
    fetch("/api/results")
      .then((r) => r.json())
      .then((d: { rows?: ResultListRow[] }) => {
        if (!cancelled) setMyResults(d.rows ?? []);
      })
      .catch(() => {
        if (!cancelled) setMyResults([]);
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  const status = result?.status ?? "held";
  const hasPaymentHold = Boolean(result?.payment_intent_id);
  const needsFinish = status === "assigned" && Boolean(result?.needs_finish);
  const awaitingCard = result != null && isAwaitingCard(result);
  const copy =
    (awaitingCard ? AWAITING_CARD_COPY : undefined) ??
    (needsFinish ? NEEDS_FINISH_COPY : undefined) ??
    (result && !hasPaymentHold ? NO_HOLD_COPY[status] : undefined) ??
    STATUS_COPY[status] ??
    STATUS_COPY.held;
  const size = result?.assigned_size ?? result?.suggested_size;
  const tier = result?.assigned_tier ?? result?.suggested_tier;
  const currency = result?.currency ?? "SGD";
  const build = result?.build;
  const showFinalBuild = status === "assigned" || status === "accepted" || status === "captured";
  const canDecide = status === "assigned" && pairedRole !== "companion";
  const repriced = searchParams.get("repriced") === "1";
  const activeStep = awaitingCard ? 0 : journeyIndex(status);
  const progressValue = ((activeStep + 1) / JOURNEY_STEPS.length) * 100;
  const isTerminalFail = status === "declined" || status === "expired";
  const showTable = signedIn && myResults.length > 1;

  const statusReturnPath = useMemo(() => {
    const qs = new URLSearchParams();
    if (token) qs.set("token", token);
    const q = qs.toString();
    return withLocale(`/results/${id}${q ? `?${q}` : ""}`, locale);
  }, [id, token, locale]);

  const journey = (
    <div className="space-y-3" id="status-journey" data-section="status-journey">
      <Progress value={isTerminalFail ? 25 : progressValue} className="h-2" />
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {JOURNEY_STEPS.map((step, index) => {
          const done = !isTerminalFail && index < activeStep;
          const current = !isTerminalFail && index === activeStep;
          return (
            <li
              key={step.id}
              className={cn(
                "rounded-lg border px-2 py-2 text-center text-xs",
                current && "border-primary bg-primary/5 font-medium text-primary",
                done &&
                  "border-emerald-500/30 bg-emerald-500/5 text-emerald-800 dark:text-emerald-300",
                !done && !current && "text-muted-foreground",
              )}
            >
              <div className="mx-auto mb-1 flex size-5 items-center justify-center rounded-full border text-[10px]">
                {done ? <Check className="size-3" /> : index + 1}
              </div>
              {step.label}
            </li>
          );
        })}
      </ol>
    </div>
  );

  const details = result ? (
    <div className="space-y-2 rounded-lg border p-4 text-sm" id="build-details" data-section="build-details">
      {result.is_pre_order ? (
        <div>
          <Badge variant="secondary">Pre-order</Badge>
        </div>
      ) : null}
      {result.product_type === "bolster" ? (
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Length</span>
          <span className="font-medium">
            {result.assigned_length ?? result.suggested_length ?? "—"}
          </span>
        </div>
      ) : (
        <>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Size</span>
            <span className="font-medium">{size ?? "—"}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Tier</span>
            <span className="font-medium capitalize">{tier ?? "—"}</span>
          </div>
        </>
      )}

      {showFinalBuild && build && (
        <>
          <div className="pt-2">
            <div className="text-muted-foreground">Fillings</div>
            <ul className="mt-1 list-disc pl-4">
              {(build.fillingSummary.length
                ? build.fillingSummary
                : [build.fillingTemplateName ?? "—"]
              ).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          {!needsFinish && (
            <>
              <div>
                <div className="text-muted-foreground">Preferences</div>
                <ul className="mt-1 list-disc pl-4">
                  {(build.preferences.length ? build.preferences : ["—"]).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-muted-foreground">Add-ons</div>
                <ul className="mt-1 list-disc pl-4">
                  {(build.addons.length ? build.addons : ["—"]).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            </>
          )}
          {build.pricing && !needsFinish && (
            <div className="space-y-1 border-t pt-2">
              {(build.pricing.services ?? []).map((s) => (
                <div key={s.label} className="flex justify-between gap-4">
                  <span className="min-w-0 text-muted-foreground">{s.label}</span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums">
                    {currency} {s.amount.toFixed(2)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="tabular-nums">
                  {currency} {build.pricing.subtotal.toFixed(2)}
                </span>
              </div>
              {build.pricing.discount && (
                <div className="flex justify-between gap-4 text-emerald-700 dark:text-emerald-400">
                  <span className="min-w-0">Discount ({build.pricing.discount.code})</span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums">
                    {build.pricing.discount.amount > 0
                      ? `−${currency} ${build.pricing.discount.amount.toFixed(2)}`
                      : "Free shipping"}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">
                  {result?.collect_at ? `Self-collect · ${result.collect_at}` : "Shipping"}
                </span>
                <span className="tabular-nums">
                  {currency} {build.pricing.shipping.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Tax</span>
                <span className="tabular-nums">
                  {currency} {build.pricing.tax.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between gap-4 font-medium">
                <span>Total</span>
                <span className="tabular-nums">
                  {currency} {build.pricing.total.toFixed(2)}
                </span>
              </div>
            </div>
          )}
        </>
      )}

      {pairedRole === "companion" && result.paired ? (
        <p className="rounded-md border bg-muted/40 p-2.5 text-xs text-muted-foreground">
          This Mbolster is part of your Mpillow order, so it is accepted and paid for
          together with it.{" "}
          <a
            className="font-medium text-foreground underline underline-offset-2"
            href={withLocale(
              `/results/${encodeURIComponent(result.paired.partner.id)}${token ? `?token=${encodeURIComponent(token)}` : ""}`,
              locale,
            )}
          >
            Go to your Mpillow
          </a>
        </p>
      ) : null}

      {pairedRole === "anchor" && result.paired ? (
        <div className="space-y-1.5 rounded-md border p-3" id="paired-mbolster" data-section="paired-mbolster">
          <div className="flex items-center justify-between gap-4">
            <span className="font-medium">Your Mbolster</span>
            <Badge variant="outline">
              {awaitingCard ? "Awaiting card" : (PARTNER_STATUS[result.paired.partner.status ?? "held"] ?? "—")}
            </Badge>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Length</span>
            <span className="font-medium">
              {result.paired.partner.assigned_length ?? result.paired.partner.suggested_length ?? "—"}
            </span>
          </div>
          {companion?.build && showFinalBuild ? (
            <div>
              <div className="text-muted-foreground">Fillings</div>
              <ul className="mt-1 list-disc pl-4">
                {(companion.build.fillingSummary.length
                  ? companion.build.fillingSummary
                  : [companion.build.fillingTemplateName ?? "—"]
                ).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {companion && (companion.final_amount ?? companion.authorized_amount) != null ? (
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">
                {companion.final_amount != null
                  ? "Total (ships with your Mpillow)"
                  : awaitingCard
                    ? "To reserve (not charged today)"
                    : "Authorized (not charged)"}
              </span>
              <span className="tabular-nums">
                {currency} {Number(companion.final_amount ?? companion.authorized_amount).toFixed(2)}
              </span>
            </div>
          ) : null}
          {companionPending && canDecide ? (
            <p className="text-xs text-muted-foreground">
              We are still building your Mbolster. You can accept both once it is ready.
            </p>
          ) : null}
          {companion?.status === "assigned" && canDecide ? (
            <Button variant="outline" size="sm" disabled={acting} onClick={() => setRemoveOpen(true)}>
              Remove Mbolster
            </Button>
          ) : null}
        </div>
      ) : null}

      {companionFinal != null && showFinalBuild && amount != null ? (
        <div className="flex justify-between gap-4 font-medium">
          <span>Total for both</span>
          <span className="tabular-nums">
            {currency} {Number(amount).toFixed(2)}
          </span>
        </div>
      ) : null}

      {!showFinalBuild && (
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">
            {awaitingCard ? "To reserve (not charged today)" : "Authorized (not charged)"}
          </span>
          <span className="font-medium tabular-nums">
            {amount != null ? `${currency} ${Number(amount).toFixed(2)}` : "—"}
          </span>
        </div>
      )}

      {awaitingCard && (
        <div className="flex flex-col gap-2 border-t pt-3" id="authorise-card" data-section="authorise-card">
          <Button className="min-h-11 w-full sm:w-auto sm:self-start" disabled={acting} onClick={() => void authoriseCard()}>
            {acting ? "Opening…" : "Authorise my card"}
          </Button>
          <p className="text-xs text-muted-foreground">
            You will enter your card on Stripe&rsquo;s secure page. Nothing is charged today.
          </p>
        </div>
      )}

      {canDecide && needsFinish && (
        <div className="flex flex-wrap gap-2 border-t pt-3" id="decide" data-section="decide">
          <Button asChild size="sm">
            <a
              href={withLocale(
                `/mp-config?result=${encodeURIComponent(id)}${token ? `&token=${encodeURIComponent(token)}` : ""}`,
                locale,
              )}
            >
              Choose your finish
            </a>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={acting}
            onClick={() => setDeclineOpen(true)}
          >
            Decline
          </Button>
        </div>
      )}

      {repriced && canDecide && (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2.5 text-xs text-amber-800 dark:text-amber-300">
          Our prices have changed since your original quote, so this total is
          today&rsquo;s price for the same build.
        </p>
      )}
      {canDecide && !needsFinish && (
        <div className="flex flex-wrap gap-2 border-t pt-3" id="decide" data-section="decide">
          <Button
            variant="default"
            size="sm"
            disabled={acting || companionPending}
            onClick={() => void accept()}
          >
            {acting
              ? "Working…"
              : hasPaymentHold
                ? companion
                  ? "Accept both"
                  : "Accept"
                : amount != null
                  ? `Pay ${currency} ${Number(amount).toFixed(2)}`
                  : "Pay"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={acting}
            onClick={() => setDeclineOpen(true)}
          >
            Decline
          </Button>
          {pairAuthorized != null &&
            pairFinal != null &&
            pairFinal > pairAuthorized && (
              <p className="w-full text-xs text-muted-foreground">
                Final total exceeds your hold — Accept will ask you to approve a top-up
                before payment is captured.
              </p>
            )}
        </div>
      )}

      {(status === "declined" || status === "expired") && (
        <div className="space-y-2 border-t pt-3" id="reorder" data-section="reorder">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={reorder} disabled={acting}>
              {acting ? "Rebuilding…" : "Reorder this build"}
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={withLocale(
                result.product_type === "bolster" ? "/mbolster-config" : "/mp-config",
                locale,
              )}>
                Start from scratch
              </a>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Reordering makes a new order with exactly this configuration, priced
            at today&rsquo;s prices. Nothing is charged until you pay.
          </p>
        </div>
      )}

      {(status === "accepted" || status === "captured") && (
        <p className="border-t pt-3 text-xs text-muted-foreground">
          After Accept you cannot cancel, and we don&apos;t offer refunds. If the fit isn&apos;t
          right once it arrives, come back for a re-adjustment or the other options for your
          product.
        </p>
      )}

      {actionMessage && (
        <p className="text-sm text-emerald-700 dark:text-emerald-300">{actionMessage}</p>
      )}

      {result.referenceImages?.length ? (
        <div className="border-t pt-3">
          <div className="text-muted-foreground">Reference photos</div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {result.referenceImages.map((img) => (
              // ponytail: native anchor opens full size, no lightbox lib
              <a key={img.id} href={img.signedUrl} target="_blank" rel="noreferrer">
                <img
                  src={img.signedUrl}
                  alt="Reference photo"
                  className="aspect-square w-full rounded-md border object-cover"
                />
              </a>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  ) : null;

  const declineDialog = (
    <Dialog open={declineOpen} onOpenChange={setDeclineOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Decline this build?</DialogTitle>
          <DialogDescription>
            {companion
              ? "Your Mbolster is cancelled with it, the card authorization hold for both is released, and you will need to start customisation again. This cannot be undone."
              : "Your card authorization hold will be released and you will need to start customisation again. This cannot be undone."}
          </DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">
            What made you decide? <span className="font-normal text-muted-foreground">(optional)</span>
          </legend>
          <div className="grid gap-1.5">
            {declineOrder.map((reason) => (
              <label
                key={reason}
                className={cn(
                  "flex min-h-10 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm",
                  declineReason === reason ? "border-primary bg-primary/5" : "hover:bg-muted/50",
                )}
              >
                <input
                  type="radio"
                  name="decline-reason"
                  value={reason}
                  checked={declineReason === reason}
                  onChange={() => setDeclineReason(reason)}
                  className="accent-primary"
                />
                {DROP_OFF_REASON_LABEL[reason]}
              </label>
            ))}
          </div>
          {declineReason && TEXT_REASONS.includes(declineReason) ? (
            <>
              <label htmlFor="decline-reason-text" className="sr-only">
                Tell us more
              </label>
              <Textarea
                id="decline-reason-text"
                rows={2}
                maxLength={DROP_OFF_TEXT_MAX}
                placeholder="Tell us more (optional)"
                value={declineText}
                onChange={(e) => setDeclineText(e.target.value)}
              />
            </>
          ) : null}
          {declineReason ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto px-0 text-muted-foreground"
              onClick={() => {
                setDeclineReason(null);
                setDeclineText("");
              }}
            >
              Clear my answer
            </Button>
          ) : null}
        </fieldset>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" disabled={acting} onClick={() => setDeclineOpen(false)}>
            Keep reviewing
          </Button>
          <Button variant="destructive" disabled={acting} onClick={() => void decline()}>
            {acting ? "Releasing…" : "Release hold and decline"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  const removeDialog = (
    <Dialog open={removeOpen} onOpenChange={setRemoveOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove the Mbolster?</DialogTitle>
          <DialogDescription>
            Your Mpillow stays as it is. The Mbolster is not charged: Accept will take
            only your Mpillow from the hold. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" disabled={acting} onClick={() => setRemoveOpen(false)}>
            Keep both
          </Button>
          <Button variant="destructive" disabled={acting} onClick={() => void removeCompanion()}>
            {acting ? "Removing…" : "Remove Mbolster"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  const resultsTable = showTable ? (
    <div className="overflow-hidden rounded-lg border max-lg:order-last">
      <div className="border-b px-4 py-3">
        <h2 className="text-sm font-medium">My results</h2>
        <p className="text-xs text-muted-foreground">Select a result to view status.</p>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Build</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Date</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {myResults.map((row) => {
            const rowSize = row.assigned_size ?? row.suggested_size;
            const rowTier = row.assigned_tier ?? row.suggested_tier;
            const selected = row.id === id;
            return (
              <TableRow
                key={row.id}
                role="button"
                tabIndex={0}
                className={cn(
                  "cursor-pointer",
                  selected && "bg-primary/5 hover:bg-primary/10",
                )}
                onClick={() => router.push(withLocale(`/results/${row.id}`, locale))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    router.push(withLocale(`/results/${row.id}`, locale));
                  }
                }}
              >
                <TableCell className="font-medium capitalize">
                  {rowSize ?? "—"} · {rowTier ?? "—"}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                    {statusTitle(row.status)}
                  </Badge>
                </TableCell>
                <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                  {row.created_at ? new Date(row.created_at).toLocaleDateString() : "—"}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  ) : null;

  if (!authReady) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }

  if (signedIn) {
    return (
      <div className={cn("relative space-y-6", showTable ? "max-w-5xl" : "max-w-3xl")}>
        {/* ponytail: status as section so hold→accept drop-off is diagnosable */}
        <div
          key={status}
          id={`status-${status}`} data-section={`status-${status}`}
          data-step={status}
          className="pointer-events-none absolute left-0 top-0 h-4 w-full"
          aria-hidden
        />
        {showTable ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
            {resultsTable}
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
                <p className="mt-2 text-sm text-muted-foreground">{copy.body}</p>
              </div>
              {journey}
              {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
              {error && <p className="text-sm text-destructive">{error}</p>}
              {details}
            </div>
          </div>
        ) : (
          <>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
              <p className="mt-2 text-sm text-muted-foreground">{copy.body}</p>
            </div>
            {journey}
            {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
            {error && <p className="text-sm text-destructive">{error}</p>}
            {details}
          </>
        )}
        {declineDialog}
        {removeDialog}
      </div>
    );
  }

  return (
    <div className="relative mx-auto w-full max-w-xl px-4 py-8 sm:py-12">
      {/* ponytail: status as section so hold→accept drop-off is diagnosable */}
      <div
        key={status}
        id={`status-${status}`} data-section={`status-${status}`}
        data-step={status}
        className="pointer-events-none absolute left-0 top-0 h-4 w-full"
        aria-hidden
      />
      <div className="flex flex-col gap-5 sm:gap-6">
        <Card className="space-y-5 p-5 sm:p-6">
          <div>
            <p className="text-sm text-muted-foreground">Result status</p>
            <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">{copy.body}</p>
          </div>
          {journey}
          {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {details}
        </Card>

        <Card className="space-y-4 p-5 sm:p-6" id="sign-in" data-section="sign-in">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Sign up / sign in</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Save this result to your account so you can check status anytime.
              {result?.customer_email ? (
                <>
                  {" "}
                  We’ll use{" "}
                  <span className="font-medium text-foreground">{result.customer_email}</span>.
                </>
              ) : null}
            </p>
          </div>
          <LoginForm
            nextPath={statusReturnPath}
            initialEmail={result?.customer_email ?? ""}
            submitLabel="Email me a sign-in link"
          />
        </Card>
      </div>
      {declineDialog}
      {removeDialog}
    </div>
  );
}

export default function ResultStatusPageRoute() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <ResultStatusPage />
    </Suspense>
  );
}
