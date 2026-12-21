"use client";

import { useState, type ReactNode } from "react";
import {
    BadgeCheck,
    Banknote,
    Check,
    CircleCheck,
    Clock,
    Copy,
    CreditCard,
    Gift,
    Landmark,
    Link2,
    Loader2,
    RefreshCw,
    Send,
    WifiOff,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { QrSvg } from "@/components/ui/qr-svg";
import {
    FREE_ORDER_LABEL,
    FREE_ORDER_METHOD,
    isOutsideStripeMethod,
    OUTSIDE_STRIPE_METHOD_LABELS,
} from "@/lib/ecommerce/outside-stripe";
import { formatCurrency } from "@/lib/i18n/currencies";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { getClientPublicOrigin } from "@/lib/site-url";
import { payLinkView, type PayLinkView } from "@/lib/staff-orders/pay-link-view";
import { PAY_LINK_LIFETIME_DAYS, payLinkPath } from "@/lib/staff-orders/shared";
import type { OrderTimelineEvent } from "@/lib/types/ecommerce";
import { cn } from "@/lib/utils";
import { MarkPaidDialog } from "./mark-paid-dialog";

export type PaymentLinkCardData = {
    token: string;
    expiresAt: string;
    createdByEmail: string | null;
    lastSentAt: string | null;
    lastSentTo: string | null;
    sendCount: number;
    locale: string;
};

export type PayLinkLive = { checkedAt: Date | null; failing: boolean; checkNow: () => void };

const date = (iso: string) =>
    new Intl.DateTimeFormat("en-SG", {
        timeZone: "Asia/Singapore",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
    }).format(new Date(iso));

const clock = (at: Date) =>
    new Intl.DateTimeFormat("en-SG", {
        timeZone: "Asia/Singapore",
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
    }).format(at);

const GREEN_BADGE =
    "bg-green-100 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800";
const AMBER_BADGE =
    "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800";
const NEUTRAL_BADGE = "border-transparent bg-foreground text-background";

const BOX = {
    live: "border-blue-500/30 bg-blue-500/10",
    stale: "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200",
    neutral: "bg-muted/50",
    green: "border-green-500/30 bg-green-500/10",
};

function methodTitle(method: string | null): string {
    if (method === "cash") return "Paid in cash";
    if (method === "bank_transfer") return "Paid by PayNow or bank transfer";
    if (method === "stripe") return "Paid by an earlier Stripe payment";
    if (method === FREE_ORDER_METHOD) return FREE_ORDER_LABEL;
    return "Paid another way";
}

function MethodIcon({ method, className, strokeWidth }: { method: string | null; className: string; strokeWidth?: number }) {
    if (method === "cash") return <Banknote className={className} strokeWidth={strokeWidth} />;
    if (method === "bank_transfer") return <Landmark className={className} strokeWidth={strokeWidth} />;
    if (method === "stripe") return <CreditCard className={className} strokeWidth={strokeWidth} />;
    if (method === FREE_ORDER_METHOD) return <Gift className={className} strokeWidth={strokeWidth} />;
    return <BadgeCheck className={className} strokeWidth={strokeWidth} />;
}

function methodLabel(method: string | null): string {
    if (method === "stripe") return "a Stripe payment";
    return OUTSIDE_STRIPE_METHOD_LABELS[isOutsideStripeMethod(method) ? method : "other"];
}

const markedLine = (view: Extract<PayLinkView, { kind: "markedPaid" }>) =>
    view.method === FREE_ORDER_METHOD
        ? `${view.by ?? "Staff"} confirmed it: free, nothing to pay`
        : `${view.by ?? "Staff"} marked it paid: ${methodLabel(view.method)}`;

function StatusBox({
    tone,
    icon,
    title,
    children,
}: {
    tone: keyof typeof BOX;
    icon: ReactNode;
    title: string;
    children?: ReactNode;
}) {
    return (
        <div role="status" className={cn("flex items-start gap-3 rounded-lg border p-3", BOX[tone])}>
            <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">{icon}</span>
            <div className="min-w-0 space-y-0.5">
                <p className="font-medium">{title}</p>
                {children}
            </div>
        </div>
    );
}

function LiveDot() {
    return (
        <span className="relative flex size-2.5" data-live-dot>
            <span className="absolute inline-flex size-full rounded-full bg-blue-500 opacity-60 motion-safe:animate-[ping_1.4s_cubic-bezier(0,0,0.2,1)_3]" />
            <span className="relative inline-flex size-2.5 rounded-full bg-blue-500" />
        </span>
    );
}

function Tile({ className, children }: { className?: string; children: ReactNode }) {
    return (
        <div className={cn("flex size-[222px] flex-col items-center justify-center gap-3 rounded-lg border p-5 text-center", className)}>
            {children}
        </div>
    );
}

export function PaymentLinkCard({
    orderId,
    order,
    timeline,
    link,
    live,
    compact,
    canEdit,
    onPaid,
}: {
    orderId: string;
    order: { status: string; paid_at: string | null; order_number: string; total: number; payment_method: string | null };
    timeline: readonly OrderTimelineEvent[];
    link: PaymentLinkCardData;
    live: PayLinkLive | null;
    compact: boolean;
    canEdit: boolean;
    onPaid: () => void;
}) {
    const [data, setData] = useState(link);
    const [sending, setSending] = useState(false);
    const [copied, setCopied] = useState(false);

    const view = payLinkView(order, timeline, { expires_at: data.expiresAt }, new Date());
    const locale = isSupportedLocale(data.locale) ? data.locale : DEFAULT_LOCALE;
    const url = `${getClientPublicOrigin()}${withLocale(payLinkPath(data.token), locale)}`;
    const amount = formatCurrency(Number(order.total));
    const open = view.kind === "waiting" || view.kind === "expired";
    const everSent = data.sendCount > 0 || Boolean(data.lastSentAt);
    const sentLine = `${
        data.lastSentAt && data.lastSentTo
            ? `Emailed to ${data.lastSentTo}, ${date(data.lastSentAt)}${data.sendCount > 1 ? ` (${data.sendCount} times)` : ""}.`
            : open
              ? "Not emailed yet."
              : "The link was never emailed."
    }${data.createdByEmail ? ` Made by ${data.createdByEmail}.` : ""}`;

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {}
    };

    const resend = async () => {
        setSending(true);
        try {
            const res = await fetch(`/api/staff-orders/${orderId}/send`, { method: "POST" });
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.ok) throw new Error(json?.error ?? "Could not send the link");
            setData((d) => ({
                ...d,
                expiresAt: json.expires_at,
                lastSentAt: new Date().toISOString(),
                lastSentTo: json.sent_to,
                sendCount: d.sendCount + 1,
            }));
            toast.success(`Payment link emailed to ${json.sent_to}`);
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not send the link");
        } finally {
            setSending(false);
        }
    };

    const title = (
        <CardTitle className="text-base flex items-center gap-2">
            <Link2 className="h-4 w-4" />
            Payment link
        </CardTitle>
    );

    if (view.kind === "closed") {
        return (
            <Card>
                <CardHeader className="pb-3">{title}</CardHeader>
                <CardContent className="space-y-3 text-sm">
                    <Badge variant="outline">Closed</Badge>
                    <p className="text-muted-foreground">{sentLine}</p>
                </CardContent>
            </Card>
        );
    }

    if (compact && "paidAt" in view) {
        return (
            <Card data-payment-link={view.kind}>
                <CardHeader className="pb-3">{title}</CardHeader>
                <CardContent className="space-y-3 text-sm">
                    <div className="flex items-center gap-3">
                        <span
                            className={cn(
                                "flex size-10 shrink-0 items-center justify-center rounded-full border",
                                view.kind === "paidByLink"
                                    ? "border-green-500/40 bg-green-500/10 text-green-700 dark:text-green-300"
                                    : "bg-muted",
                            )}
                        >
                            {view.kind === "paidByLink" ? (
                                <Check className="size-5" />
                            ) : (
                                <MethodIcon method={view.kind === "markedPaid" ? view.method : null} className="size-5" />
                            )}
                        </span>
                        <div className="min-w-0">
                            <p className="font-medium break-words">
                                {view.kind === "paidByLink"
                                    ? "Paid through the link"
                                    : view.kind === "markedPaid"
                                      ? markedLine(view)
                                      : "Paid"}
                            </p>
                            <p className="text-muted-foreground">
                                {amount} · {date(view.paidAt)}
                            </p>
                        </div>
                    </div>
                    <p className="border-t pt-3 text-xs text-muted-foreground">The link is closed. {sentLine}</p>
                </CardContent>
            </Card>
        );
    }

    const failing = open && Boolean(live?.failing);
    const checkedAt = open ? live?.checkedAt : null;

    return (
        <Card
            data-payment-link={view.kind}
            className={cn(view.kind === "paidByLink" && "border-green-500/40")}
        >
            <CardHeader className="pb-3">
                {title}
                {checkedAt ? (
                    <CardAction className="self-center">
                        <p
                            className={cn(
                                "text-xs",
                                failing ? "font-medium text-amber-700 dark:text-amber-400" : "text-muted-foreground",
                            )}
                        >
                            {failing ? `Not checking: last checked ${clock(checkedAt)}` : `Live · last checked ${clock(checkedAt)}`}
                        </p>
                    </CardAction>
                ) : null}
            </CardHeader>
            <CardContent className="flex flex-col gap-4 text-sm md:flex-row md:items-start md:gap-6">
                <div className="flex shrink-0 flex-col items-center gap-2">
                    {view.kind === "waiting" ? (
                        <>
                            <div className="rounded-lg border bg-white p-3">
                                <QrSvg text={url} px={196} label="Payment link QR code" />
                            </div>
                            <p className="font-medium">Scan to pay on a phone</p>
                        </>
                    ) : view.kind === "expired" ? (
                        <>
                            <Tile className="border-dashed bg-muted/40">
                                <Clock className="size-12 text-muted-foreground" strokeWidth={1.5} />
                                <span className="text-muted-foreground">The QR comes back when you renew the link</span>
                            </Tile>
                            <p className="font-medium text-muted-foreground">Link expired</p>
                        </>
                    ) : view.kind === "paidByLink" ? (
                        <>
                            <Tile className="border-green-500/40 bg-green-500/10">
                                <CircleCheck className="size-24 text-green-600 dark:text-green-400" strokeWidth={1.5} />
                            </Tile>
                            <p className="font-medium text-green-700 dark:text-green-400">Paid</p>
                        </>
                    ) : (
                        <PaidTile view={view} />
                    )}
                    <p className="text-2xl font-bold tracking-tight">{amount}</p>
                </div>

                <div className="min-w-0 flex-1 space-y-3">
                    {view.kind === "waiting" || view.kind === "expired" ? (
                        <>
                            <div className="flex flex-wrap items-center gap-2">
                                {view.kind === "waiting" ? (
                                    <>
                                        <Badge variant="outline" className={AMBER_BADGE}>
                                            Awaiting payment
                                        </Badge>
                                        <span className="text-muted-foreground">until {date(data.expiresAt)}</span>
                                    </>
                                ) : (
                                    <>
                                        <Badge variant="outline">Expired</Badge>
                                        <span className="text-muted-foreground">on {date(data.expiresAt)}</span>
                                    </>
                                )}
                            </div>

                            {failing ? (
                                <StatusBox
                                    tone="stale"
                                    icon={<WifiOff className="size-4" />}
                                    title="Can’t check for the payment right now"
                                >
                                    <p>
                                        Trying again every few seconds. If the customer says they paid, check before you do
                                        anything else.
                                    </p>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="mt-2"
                                        onClick={() => live?.checkNow()}
                                    >
                                        <RefreshCw className="h-4 w-4" />
                                        Check now
                                    </Button>
                                </StatusBox>
                            ) : view.kind === "waiting" ? (
                                <StatusBox tone="live" icon={<LiveDot />} title="Waiting for a payment through this link">
                                    <p className="text-muted-foreground">
                                        When the customer scans this QR and pays, this card turns green by itself, with
                                        nothing to press. A payment by the shop’s printed QR never shows here.
                                    </p>
                                </StatusBox>
                            ) : (
                                <StatusBox
                                    tone="neutral"
                                    icon={<Clock className="size-4 text-muted-foreground" />}
                                    title="The link expired before the customer paid"
                                >
                                    <p className="text-muted-foreground">
                                        Renew it to give them another {PAY_LINK_LIFETIME_DAYS} days. A payment that was already
                                        under way still shows here by itself.
                                    </p>
                                </StatusBox>
                            )}

                            <p className="text-muted-foreground">{sentLine}</p>

                            <div className="flex gap-2">
                                <Input
                                    readOnly
                                    value={url}
                                    suppressHydrationWarning
                                    aria-label="Payment link"
                                    onFocus={(e) => e.currentTarget.select()}
                                    className="text-xs"
                                />
                                <Button type="button" variant="outline" size="icon" onClick={() => void copy()} aria-label="Copy link">
                                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                                </Button>
                            </div>
                            {canEdit ? (
                                <>
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            className="w-full md:w-auto"
                                            onClick={() => void resend()}
                                            disabled={sending}
                                        >
                                            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                                            {view.kind === "expired"
                                                ? everSent
                                                    ? "Renew and email again"
                                                    : "Renew and email it"
                                                : everSent
                                                  ? "Email the link again"
                                                  : "Email the link"}
                                        </Button>
                                        <p className="text-xs text-muted-foreground">
                                            {view.kind === "expired" ? "Renewing" : everSent ? "Sending it again" : "Sending it"} gives
                                            it another {PAY_LINK_LIFETIME_DAYS} days.
                                        </p>
                                    </div>
                                    <div className="flex flex-col gap-3 border-t pt-3 md:flex-row md:items-center md:justify-between">
                                        <p className="text-xs text-muted-foreground md:max-w-md">
                                            Paid by the shop’s printed QR, cash, transfer or the card reader instead? Check the money
                                            reached us, then record it here. A payment through this link records itself.
                                        </p>
                                        <MarkPaidDialog
                                            orderId={orderId}
                                            orderNumber={order.order_number}
                                            total={Number(order.total)}
                                            onPaid={onPaid}
                                        />
                                    </div>
                                </>
                            ) : null}
                        </>
                    ) : view.kind === "paidByLink" ? (
                        <>
                            <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="outline" className={GREEN_BADGE}>
                                    Paid through the link
                                </Badge>
                                <span className="text-muted-foreground">{date(view.paidAt)}</span>
                            </div>
                            <StatusBox
                                tone="green"
                                icon={<CircleCheck className="size-4 text-green-600 dark:text-green-400" />}
                                title={`The customer paid ${amount} on their phone`}
                            >
                                <p className="text-muted-foreground">
                                    Stripe confirmed it. Nothing to press: the order is already marked paid.
                                </p>
                            </StatusBox>
                            <p className="border-t pt-3 text-xs text-muted-foreground">
                                The link stops working now that the order is paid. {sentLine}
                            </p>
                        </>
                    ) : view.kind === "markedPaid" ? (
                        <>
                            <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="outline" className={NEUTRAL_BADGE}>
                                    {view.method === FREE_ORDER_METHOD ? "Free" : "Marked paid by staff"}
                                </Badge>
                                <span className="text-muted-foreground">{date(view.paidAt)}</span>
                            </div>
                            <StatusBox tone="neutral" icon={<BadgeCheck className="size-4" />} title={markedLine(view)} />
                            <p className="border-t pt-3 text-xs text-muted-foreground">
                                {view.method === FREE_ORDER_METHOD
                                    ? "The link was never needed: there was nothing to pay."
                                    : "The link stopped working when it was marked paid."}
                            </p>
                        </>
                    ) : (
                        <>
                            <Badge variant="outline" className={NEUTRAL_BADGE}>
                                Paid
                            </Badge>
                            <p>Paid {date(view.paidAt)}. See the timeline for how.</p>
                            <p className="border-t pt-3 text-xs text-muted-foreground">{sentLine}</p>
                        </>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}

function PaidTile({ view }: { view: Extract<PayLinkView, { kind: "markedPaid" | "paid" }> }) {
    return (
        <>
            <Tile className="bg-muted/50">
                <MethodIcon
                    method={view.kind === "markedPaid" ? view.method : null}
                    className="size-20 text-foreground/80"
                    strokeWidth={1.5}
                />
            </Tile>
            <p className="font-medium">{view.kind === "markedPaid" ? methodTitle(view.method) : "Paid"}</p>
        </>
    );
}
