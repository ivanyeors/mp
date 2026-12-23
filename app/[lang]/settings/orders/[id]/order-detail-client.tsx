"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
    Package,
    Truck,
    CreditCard,
    User,
    Mail,
    Phone,
    MapPin,
    Plus,
    Save,
    Send,
    Clock,
    Loader2,
    ChevronLeft,
    ClipboardList,
    Link2,
    Unlink,
    Search,
    ExternalLink,
    RotateCcw,
    Ban,
    TrendingUp,
    PackageCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { NeedsAttentionBadge } from "../needs-attention-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
    Select,
    SelectContent,
    SelectGroupLabel,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { OrderJourney } from "./order-journey";
import { JOURNEY_FINAL, JOURNEY_START, JOURNEY_STATUSES } from "@/lib/ecommerce/order-journey";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import { useSettingsBreadcrumbDetail } from "@/components/settings/settings-breadcrumb-context";
import { formatCurrency } from "@/lib/i18n/currencies";
import { formatAdminDateTimeMY } from "@/lib/format/admin-date";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import type { Order, OrderItem, OrderMargin, OrderTimelineEvent, OrderStatus } from "@/lib/types/ecommerce";
import {
    groupBuildLinesByRole,
    isResultOrderBuildSnapshot,
} from "@/lib/results/order-build-snapshot";
import { withDiscountLabel } from "@/lib/pricing/addon-lines";
import { isStaffBuildSnapshot, staffBuildFillingLabel } from "@/lib/staff-orders/build-snapshot";
import {
    PAYMENT_EVENT_RETRIES,
    PAYMENT_EVENT_RETRY_MS,
    awaitsLinkPayment,
    hasPaymentEvent,
    payLinkView,
} from "@/lib/staff-orders/pay-link-view";
import { useOrderPaymentWatch, type OrderRow } from "@/hooks/use-order-payment-watch";
import { toast } from "sonner";
import { PlacementBreakdown } from "./placement-breakdown";
import { orderLineLabel } from "@/lib/spatial-fillings/filling-groups";
import { isResultCustomisedOrder } from "@/lib/results/post-delivery-refund";
import { orderEarnLine, orderLineDiscounts, splitOrderDiscount, type OrderEarn } from "@/lib/points/order-lines";
import { collectLocationOf } from "@/lib/shipping/self-collect";
import { isSoldOrderStatus } from "@/lib/ecommerce/sold-status";
import { orderStatusLabel } from "@/lib/shop/order-display";
import { cn } from "@/lib/utils";
import { isPaidOrder, refundableAmount } from "@/lib/ecommerce/admin-refund";
import { EasyshipFulfilment } from "./easyship-fulfilment";
import { fulfilmentAction } from "@/lib/ecommerce/fulfilment-action";
import { AWAITING_PAYMENT, resultAwaitsPayment } from "@/components/results/awaiting-payment-note";
import { RefundDialog, type RefundIssued } from "./refund-dialog";
import { PaymentLinkCard, type PaymentLinkCardData } from "./payment-link-card";
import { RecordRefundDialog } from "./record-refund-dialog";
import { isFreeOrder, paidOutsideStripe, paymentMethodLabel } from "@/lib/ecommerce/outside-stripe";
import type { OrderPeople } from "@/lib/ecommerce/admin/order-people";
import { LineResultDetails, OtherOrders, UnitsFor } from "./order-people";

const OFF_JOURNEY_STATUSES: OrderStatus[] = ["cancelled", "partially_refunded", "refunded"];

function journeyOptionLabel(status: OrderStatus): string {
    if (status === JOURNEY_START) return `${orderStatusLabel(status)} · start`;
    if (status === JOURNEY_FINAL) return `${orderStatusLabel(status)} · final`;
    return orderStatusLabel(status);
}

const PHONE_TIMELINE_LIMIT = 5;

function formatSGD(amount: number): string {
    return formatCurrency(amount);
}

function formatDate(dateStr: string): string {
    return formatAdminDateTimeMY(dateStr);
}

type PlacedLine = { item_id: number; made_of_item_id?: number | null; made_of_name?: string; name?: string };

const placedKey = (line: PlacedLine) => `${line.item_id}/${line.made_of_item_id ?? ""}`;

function placedNames(lines: readonly PlacedLine[]): (piece: PlacedLine) => string {
    const byKey = new Map(lines.map((l) => [placedKey(l), orderLineLabel(l, true)]));
    return (piece) => byKey.get(placedKey(piece)) ?? orderLineLabel(piece, true);
}

function orderHasRestockableLines(order: Order): boolean {
    return (order.items ?? []).some(
        (item) => item.quantity - (item.returned_quantity ?? 0) > 0
    );
}

function shouldPromptRestock(order: Order): boolean {
    const refunded =
        order.status === "refunded" ||
        order.status === "partially_refunded" ||
        Number(order.amount_refunded ?? 0) > 0;
    return refunded && orderHasRestockableLines(order);
}

type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

function orderStatusBadgeVariant(status: OrderStatus): BadgeVariant {
    switch (status) {
        case "pending":
            return "secondary";
        case "confirmed":
            return "default";
        case "cancelled":
            return "destructive";
        case "refunded":
        case "partially_refunded":
            return "outline";
        default:
            return "default";
    }
}

function orderStatusBadgeClass(status: OrderStatus): string {
    switch (status) {
        case "processing":
            return "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800";
        case "shipped":
            return "bg-purple-100 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:text-purple-300 dark:border-purple-800";
        case "delivered":
            return "bg-green-100 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800";
        default:
            return "";
    }
}

function formatMarginPct(pct: number | null | undefined): string {
    if (pct == null || Number.isNaN(pct)) return "—";
    return `${pct.toFixed(1)}%`;
}


export type OrderDetailInitialData = {
    order: {
        ok: true;
        row: Record<string, unknown>;
        margin: OrderMargin | null;
    } | null;
    pointsEarn?: OrderEarn | null;
    people?: OrderPeople | null;
    timeline: { ok: true; rows: OrderTimelineEvent[]; events: OrderTimelineEvent[] } | null;
    mpConfigLinks: {
        ok: true;
        responses: Array<{
            id: string;
            data: Record<string, unknown> | null;
            is_final: boolean;
            status?: string | null;
            order_id?: string | null;
            source: string;
            order_item_id: string | null;
            created_at: string;
        }>;
    } | null;
    paymentLink?: PaymentLinkCardData | null;
};

const polledTimeline = (row: OrderRow): OrderTimelineEvent[] | null =>
    Array.isArray(row.timeline) ? (row.timeline as OrderTimelineEvent[]) : null;

const linkPaymentSettled = (row: OrderRow) =>
    !awaitsLinkPayment({
        status: String(row.status ?? ""),
        paid_at: typeof row.paid_at === "string" ? row.paid_at : null,
    });

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function normalizeOrderRow(row: Record<string, unknown>): Order {
    return {
        ...row,
        items: row.order_items ?? row.items ?? [],
    } as unknown as Order;
}

export default function OrderDetailPage({
    initialData,
    canEdit,
    canRefund,
}: {
    initialData?: OrderDetailInitialData;
    canEdit: boolean;
    canRefund: boolean;
}) {
    const pathname = usePathname() ?? "/";
    const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
    const to = useCallback((href: string) => withLocale(href, locale), [locale]);
    const params = useParams<{ id: string }>();
    const orderId = params.id;

    const initialOrder = initialData?.order
        ? normalizeOrderRow(initialData.order.row)
        : null;

    const [order, setOrder] = useState<Order | null>(initialOrder);
    const [margin, setMargin] = useState<OrderMargin | null>(initialData?.order?.margin ?? null);
    const [timeline, setTimeline] = useState<OrderTimelineEvent[]>(
        initialData?.timeline?.events ?? initialData?.timeline?.rows ?? [],
    );
    const [loading, setLoading] = useState(!initialData?.order);
    const [timelineLoading, setTimelineLoading] = useState(!initialData?.timeline);

    const skipOrderFetch = useRef(Boolean(initialData?.order));
    const skipTimelineFetch = useRef(Boolean(initialData?.timeline));
    const skipMpConfigFetch = useRef(Boolean(initialData?.mpConfigLinks));

    useSettingsBreadcrumbDetail(order ? `#${order.order_number}` : null);

    const [newStatus, setNewStatus] = useState<OrderStatus | "">(
        (initialOrder?.status as OrderStatus | undefined) ?? "",
    );
    const [updatingStatus, setUpdatingStatus] = useState(false);

    const [internalNotes, setInternalNotes] = useState(initialOrder?.internal_notes ?? "");
    const [savingNotes, setSavingNotes] = useState(false);

    const [timelineNote, setTimelineNote] = useState("");
    const [showAllTimeline, setShowAllTimeline] = useState(false);
    const [showPlacements, setShowPlacements] = useState(false);
    const [addingNote, setAddingNote] = useState(false);

    const [fulfillOpen, setFulfillOpen] = useState(false);
    const [trackingNumber, setTrackingNumber] = useState("");
    const [trackingUrl, setTrackingUrl] = useState("");
    const [fulfilling, setFulfilling] = useState(false);
    const [collectOpen, setCollectOpen] = useState(false);
    const [collecting, setCollecting] = useState(false);
    const [collectError, setCollectError] = useState<string | null>(null);

    type MpConfigLinked = {
        id: string;
        data: Record<string, unknown> | null;
        is_final: boolean;
        status?: string | null;
        order_id?: string | null;
        source: string;
        created_at: string;
    };
    const [mpConfigResponses, setMpConfigResponses] = useState<MpConfigLinked[]>(
        initialData?.mpConfigLinks?.responses ?? [],
    );
    const [mpConfigLoading, setMpConfigLoading] = useState(!initialData?.mpConfigLinks);
    const [linkDialogOpen, setLinkDialogOpen] = useState(false);
    const [linkSearch, setLinkSearch] = useState("");
    const [linkCandidates, setLinkCandidates] = useState<MpConfigLinked[]>([]);
    const [linkCandidatesLoading, setLinkCandidatesLoading] = useState(false);
    const [linking, setLinking] = useState(false);
    const [creating, setCreating] = useState(false);

    const [cancelOpen, setCancelOpen] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [restockOpen, setRestockOpen] = useState(false);
    const [restockQty, setRestockQty] = useState<Record<string, string>>({});
    const [restockRefundId, setRestockRefundId] = useState<string | null>(null);
    const [restocking, setRestocking] = useState(false);
    const [deductingStock, setDeductingStock] = useState(false);
    const [stockError, setStockError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [returnAcknowledged, setReturnAcknowledged] = useState(false);
    const [decidingRefund, setDecidingRefund] = useState(false);

    const fetchOrder = useCallback(async (opts?: { keepNotes?: boolean }): Promise<Order | null> => {
        try {
            const res = await fetch(`/api/shop/orders/${orderId}`);
            const json = await res.json();
            if (!res.ok || !json?.row) return null;
            const normalized = normalizeOrderRow(json.row);
            setOrder(normalized);
            setMargin(json.margin ?? null);
            if (!opts?.keepNotes) setInternalNotes(normalized.internal_notes ?? "");
            setNewStatus(normalized.status ?? "");
            return normalized;
        } catch {
            return null;
        } finally {
            setLoading(false);
        }
    }, [orderId]);

    const fetchTimeline = useCallback(async (opts?: { quiet?: boolean }): Promise<OrderTimelineEvent[] | null> => {
        if (!opts?.quiet) setTimelineLoading(true);
        try {
            const res = await fetch(`/api/shop/orders/${orderId}/timeline`);
            const json = await res.json();
            const events: OrderTimelineEvent[] | undefined = json?.events ?? json?.rows;
            if (!res.ok || !Array.isArray(events)) return null;
            setTimeline(events);
            return events;
        } catch {
            return null;
        } finally {
            setTimelineLoading(false);
        }
    }, [orderId]);

    useEffect(() => {
        if (skipOrderFetch.current) {
            skipOrderFetch.current = false;
        } else {
            fetchOrder();
        }
        if (skipTimelineFetch.current) {
            skipTimelineFetch.current = false;
        } else {
            fetchTimeline();
        }
    }, [fetchOrder, fetchTimeline]);

    const updateStatus = async () => {
        if (!newStatus || !order) return;
        setUpdatingStatus(true);
        try {
            await fetch(`/api/shop/orders/${orderId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: newStatus }),
            });
            await fetchOrder();
            await fetchTimeline();
        } finally {
            setUpdatingStatus(false);
        }
    };

    const saveNotes = async () => {
        setSavingNotes(true);
        try {
            await fetch(`/api/shop/orders/${orderId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ internal_notes: internalNotes }),
            });
        } finally {
            setSavingNotes(false);
        }
    };

    const addTimelineNote = async () => {
        if (!timelineNote.trim()) return;
        setAddingNote(true);
        try {
            await fetch(`/api/shop/orders/${orderId}/timeline`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ event_type: "note", message: timelineNote }),
            });
            setTimelineNote("");
            await fetchTimeline();
        } finally {
            setAddingNote(false);
        }
    };

    const handleFulfill = async () => {
        setFulfilling(true);
        try {
            await fetch(`/api/shop/orders/${orderId}/fulfill`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ tracking_number: trackingNumber, tracking_url: trackingUrl }),
            });
            setFulfillOpen(false);
            setTrackingNumber("");
            setTrackingUrl("");
            await fetchOrder();
            await fetchTimeline();
        } finally {
            setFulfilling(false);
        }
    };

    const handleCollect = async () => {
        setCollecting(true);
        setCollectError(null);
        try {
            const res = await fetch(`/api/shop/orders/${orderId}/collect`, { method: "POST" }).catch(() => null);
            if (!res) {
                setCollectError("Could not reach the server. Check the connection and try again.");
                return;
            }
            if (!res.ok) {
                const body = await res.json().catch(() => null);
                setCollectError(typeof body?.error === "string" ? body.error : "Could not mark this order as collected.");
                return;
            }
            setCollectOpen(false);
            await fetchOrder();
            await fetchTimeline();
        } finally {
            setCollecting(false);
        }
    };

    const fetchMpConfigLinks = useCallback(async () => {
        setMpConfigLoading(true);
        try {
            const res = await fetch(`/api/shop/orders/${orderId}/mp-config-link`);
            const json = await res.json();
            setMpConfigResponses(json.responses ?? []);
        } catch {
            setMpConfigResponses([]);
        } finally {
            setMpConfigLoading(false);
        }
    }, [orderId]);

    useEffect(() => {
        if (skipMpConfigFetch.current) {
            skipMpConfigFetch.current = false;
            return;
        }
        fetchMpConfigLinks();
    }, [fetchMpConfigLinks]);

    const paymentLink = initialData?.paymentLink ?? null;
    const [cardStartedOnTop] = useState(() => initialOrder != null && awaitsLinkPayment(initialOrder));
    const watching = paymentLink != null && order != null && awaitsLinkPayment(order);
    const paymentWatch = useOrderPaymentWatch(watching ? orderId : null, linkPaymentSettled, (row) => void refreshAfterPayment(row));
    async function refreshAfterPayment(settled?: OrderRow) {
        const polled = settled ? normalizeOrderRow(settled) : null;
        const polledEvents = settled ? polledTimeline(settled) : null;
        if (polled) {
            if (polledEvents) setTimeline(polledEvents);
            setOrder(polled);
            setNewStatus(polled.status ?? "");
        }
        const [read, events] = await Promise.all([
            fetchOrder({ keepNotes: true }),
            fetchTimeline({ quiet: true }),
            fetchMpConfigLinks(),
        ]);
        const fresh = read ?? polled;
        let freshEvents = events ?? polledEvents;
        if (settled && fresh && awaitsLinkPayment(fresh)) paymentWatch.checkNow();
        if (!fresh || !paymentLink) return;
        for (let tries = 0; fresh.paid_at && !hasPaymentEvent(freshEvents ?? []) && tries < PAYMENT_EVENT_RETRIES; tries++) {
            await pause(PAYMENT_EVENT_RETRY_MS);
            freshEvents = (await fetchTimeline({ quiet: true })) ?? freshEvents;
        }
        if (!freshEvents) return;
        if (payLinkView(fresh, freshEvents, { expires_at: paymentLink.expiresAt }, new Date()).kind !== "paidByLink") return;
        toast.success(`Order #${fresh.order_number} paid.`, { description: "The customer paid through the link." });
    }

    const searchUnlinkedResults = useCallback(async (query: string) => {
        setLinkCandidatesLoading(true);
        try {
            const res = await fetch(`/api/mp-config/responses?limit=50&offset=0`);
            const json = await res.json();
            const all = (json.rows ?? []) as MpConfigLinked[];
            const q = query.trim().toLowerCase();
            const candidates = all.filter((r) => {
                if (r.order_id || r.status === "awaiting_payment") return false;
                if (!q) return true;
                const name = String((r.data as Record<string, unknown>)?.name ?? "").toLowerCase();
                return name.includes(q) || r.id.toLowerCase().includes(q);
            });
            setLinkCandidates(candidates);
        } catch {
            setLinkCandidates([]);
        } finally {
            setLinkCandidatesLoading(false);
        }
    }, []);

    const handleLinkResult = useCallback(async (responseId: string) => {
        setLinking(true);
        try {
            await fetch(`/api/shop/orders/${orderId}/mp-config-link`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ response_id: responseId }),
            });
            setLinkDialogOpen(false);
            await fetchMpConfigLinks();
        } finally {
            setLinking(false);
        }
    }, [orderId, fetchMpConfigLinks]);

    const handleCreateResult = useCallback(async () => {
        setCreating(true);
        try {
            const res = await fetch(`/api/shop/orders/${orderId}/mp-config-link`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ create: true }),
            });
            const json = await res.json();
            await fetchMpConfigLinks();
            if (json.created) {
                window.open(to(`/settings/results/${json.created}`), "_blank");
            }
        } finally {
            setCreating(false);
        }
    }, [orderId, fetchMpConfigLinks, to]);

    const handleUnlinkResult = useCallback(async (responseId: string) => {
        try {
            await fetch(`/api/shop/orders/${orderId}/mp-config-link`, {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ response_id: responseId }),
            });
            await fetchMpConfigLinks();
        } catch {}
    }, [orderId, fetchMpConfigLinks]);

    const refundableRemaining = order ? refundableAmount(order) : 0;

    const isResultOrder = order
        ? isResultCustomisedOrder(order.items ?? [])
        : false;
    const pendingRefundRequest = order?.refund_request_status === "requested";

    const stripeRefundable =
        canRefund &&
        !!order?.payment_reference &&
        order.status !== "refunded" &&
        order.status !== "pending" &&
        order.status !== "payment_failed" &&
        refundableRemaining > 0;

    const canRecordRefund =
        canRefund &&
        !!order &&
        paidOutsideStripe(order) &&
        !order.payment_reference &&
        order.status !== "refunded" &&
        refundableRemaining > 0;

    const canCancel =
        !!order &&
        order.status !== "cancelled" &&
        order.status !== "refunded" &&
        !isResultOrder &&
        (canRefund || !isPaidOrder(order));

    const canRestock =
        !!order &&
        (restockOpen ||
            (order.status === "cancelled" && isFreeOrder(order)) ||
            order.status === "refunded" ||
            order.status === "partially_refunded" ||
            Number(order.amount_refunded ?? 0) > 0);

    const handleRefunded = async (issued: RefundIssued) => {
        setActionError(null);
        const updated = await fetchOrder();
        await fetchTimeline();
        if (issued.reason !== "returned" || !updated || !orderHasRestockableLines(updated)) return;
        const prefill: Record<string, string> = {};
        for (const item of updated.items ?? []) {
            const left = item.quantity - (item.returned_quantity ?? 0);
            const qty = Math.min(issued.returnedQuantities[item.id] ?? 0, left);
            if (qty > 0) prefill[item.id] = String(qty);
        }
        setRestockQty(prefill);
        setRestockRefundId(issued.stripeRefundId);
        setRestockOpen(true);
    };

    const handleCancel = async () => {
        setCancelling(true);
        setActionError(null);
        try {
            const res = await fetch(`/api/shop/orders/${orderId}/cancel`, {
                method: "POST",
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error ?? "Couldn't cancel the order.");
            setCancelOpen(false);
            await fetchOrder();
            await fetchTimeline();
        } catch (e) {
            setActionError(e instanceof Error ? e.message : "Couldn't cancel the order.");
        } finally {
            setCancelling(false);
        }
    };

    const handleRefundRequestDecide = async (action: "approve" | "reject") => {
        setDecidingRefund(true);
        setActionError(null);
        try {
            const res = await fetch(`/api/shop/orders/${orderId}/refund-request`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action,
                    in_person_return_acknowledged:
                        action === "approve" ? returnAcknowledged : undefined,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error ?? "Couldn't update the refund request.");
            setReturnAcknowledged(false);
            const updated = await fetchOrder();
            await fetchTimeline();
            if (action === "approve" && updated && shouldPromptRestock(updated)) {
                setRestockOpen(true);
            }
        } catch (e) {
            setActionError(e instanceof Error ? e.message : "Couldn't update the refund request.");
        } finally {
            setDecidingRefund(false);
        }
    };

    const handleDeductStock = async () => {
        setDeductingStock(true);
        setStockError(null);
        try {
            const res = await fetch(`/api/shop/orders/${orderId}/deduct-stock`, { method: "POST" });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error ?? "Couldn't deduct stock.");
            await fetchOrder();
            await fetchTimeline();
        } catch (e) {
            setStockError(e instanceof Error ? e.message : "Couldn't deduct stock.");
        } finally {
            setDeductingStock(false);
        }
    };

    const handleRestock = async () => {
        if (!order) return;
        const items = (order.items ?? [])
            .map((item) => {
                const qty = Number.parseInt(restockQty[item.id] ?? "0", 10);
                if (!qty || qty <= 0) return null;
                return { order_item_id: item.id, quantity: qty };
            })
            .filter(Boolean) as Array<{ order_item_id: string; quantity: number }>;

        if (items.length === 0) {
            setActionError("Enter a quantity for at least one line.");
            return;
        }

        setRestocking(true);
        setActionError(null);
        try {
            const res = await fetch(`/api/shop/orders/${orderId}/restock`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    items,
                    ...(restockRefundId ? { stripe_refund_id: restockRefundId } : {}),
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error ?? "Couldn't restock.");
            setRestockOpen(false);
            setRestockQty({});
            setRestockRefundId(null);
            await fetchOrder();
            await fetchTimeline();
        } catch (e) {
            setActionError(e instanceof Error ? e.message : "Couldn't restock.");
        } finally {
            setRestocking(false);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-24">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        );
    }

    if (!order) {
        return (
            <div className="space-y-4">
                <Button variant="ghost" size="sm" asChild>
                    <Link href={to("/settings/orders")}>
                        <ChevronLeft className="mr-1 h-4 w-4" />
                        Back to orders
                    </Link>
                </Button>
                <p className="text-muted-foreground">Order not found.</p>
            </div>
        );
    }

    const customClass = orderStatusBadgeClass(order.status);
    const fulfilment = fulfilmentAction(order);
    const collectLocation = collectLocationOf(order.shipping_address);
    const badgeVariant = orderStatusBadgeVariant(order.status);
    const {
        discount: couponDiscount,
        lineDiscount,
        pointsUsed,
    } = splitOrderDiscount(order.discount_amount, order.points_spent, orderLineDiscounts(order.items));
    const hasUnitCost = (order.items ?? []).some(
        (item) => item.unit_cost != null && item.unit_cost > 0
    );

    const cardOnTop = cardStartedOnTop || awaitsLinkPayment(order);
    const paymentLinkCard = paymentLink ? (
        <PaymentLinkCard
            orderId={order.id}
            order={{
                status: order.status,
                paid_at: order.paid_at,
                order_number: order.order_number,
                total: order.total,
                payment_method: order.payment_method,
            }}
            timeline={timeline}
            link={paymentLink}
            live={watching ? paymentWatch : null}
            compact={!cardOnTop}
            canEdit={canEdit}
            onPaid={() => void refreshAfterPayment()}
        />
    ) : null;
    const people = initialData?.people ?? null;
    const unitsOf = (itemId: string) => people?.units?.filter((u) => u.orderItemId === itemId) ?? [];

    return (
        <div className="space-y-4 md:space-y-6">
            <div className="flex items-center gap-4">
                <Button variant="ghost" size="sm" asChild className="max-md:hidden">
                    <Link href={to("/settings/orders")}>
                        <ChevronLeft className="mr-1 h-4 w-4" />
                        Orders
                    </Link>
                </Button>
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">
                        Order #{order.order_number}
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">
                        Placed {formatDate(order.created_at)}
                    </p>
                </div>
            </div>

            {cardOnTop ? paymentLinkCard : null}

            <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-3">
                <div className="lg:col-span-2 space-y-6 max-md:contents max-md:space-y-0">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base">Order items</CardTitle>
                        </CardHeader>
                        <CardContent className="p-0">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-muted/50 hover:bg-muted/50">
                                        <TableHead className="px-4 w-12" />
                                        <TableHead className="px-4">Product</TableHead>
                                        <TableHead className="px-4 hidden sm:table-cell">SKU</TableHead>
                                        <TableHead className="px-4 text-right">Qty</TableHead>
                                        <TableHead className="px-4 text-right hidden md:table-cell">Returned</TableHead>
                                        <TableHead className="px-4 text-right hidden sm:table-cell">
                                            Unit price
                                        </TableHead>
                                        {hasUnitCost && (
                                            <TableHead className="px-4 text-right hidden lg:table-cell">
                                                Unit cost
                                            </TableHead>
                                        )}
                                        <TableHead className="px-4 text-right">Total</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {(order.items ?? []).map((item) => (
                                        <TableRow key={item.id}>
                                            <TableCell className="px-4 py-2 w-12">
                                                {item.image_url ? (
                                                    <div className="relative h-10 w-10 overflow-hidden rounded-md border bg-muted shrink-0">
                                                        <Image
                                                            src={item.image_url}
                                                            alt={item.product_title}
                                                            fill
                                                            className="object-cover"
                                                            sizes="40px"
                                                        />
                                                    </div>
                                                ) : (
                                                    <div className="flex h-10 w-10 items-center justify-center rounded-md border bg-muted shrink-0">
                                                        <Package className="h-4 w-4 text-muted-foreground/50" />
                                                    </div>
                                                )}
                                            </TableCell>
                                            <TableCell className="px-4 py-3">
                                                <p className="font-medium text-sm">
                                                    {item.product_title}
                                                    {item.kind === "service" && (
                                                        <Badge variant="outline" className="ml-2 text-[10px] align-middle">
                                                            Service
                                                        </Badge>
                                                    )}
                                                </p>
                                                {item.variant_title && (
                                                    <p className="text-xs text-muted-foreground mt-0.5">
                                                        {item.variant_title}
                                                    </p>
                                                )}
                                                <UnitsFor units={unitsOf(item.id)} />
                                            </TableCell>
                                            <TableCell className="px-4 hidden sm:table-cell text-xs text-muted-foreground">
                                                {item.sku || "—"}
                                            </TableCell>
                                            <TableCell className="px-4 text-right text-sm">
                                                {item.quantity}
                                            </TableCell>
                                            <TableCell className="px-4 text-right text-sm hidden md:table-cell text-muted-foreground">
                                                {item.returned_quantity ?? 0}
                                            </TableCell>
                                            <TableCell className="px-4 text-right text-sm hidden sm:table-cell text-muted-foreground">
                                                {formatSGD(item.unit_price)}
                                            </TableCell>
                                            {hasUnitCost && (
                                                <TableCell className="px-4 text-right text-sm hidden lg:table-cell text-muted-foreground">
                                                    {item.unit_cost != null && item.unit_cost > 0
                                                        ? formatSGD(item.unit_cost)
                                                        : "—"}
                                                </TableCell>
                                            )}
                                            <TableCell className="px-4 text-right text-sm font-medium">
                                                {Number(item.discount_amount ?? 0) > 0 ? (
                                                    <>
                                                        <s className="block text-xs font-normal text-muted-foreground">
                                                            {formatSGD(item.total_price)}
                                                        </s>
                                                        {formatSGD(
                                                            Math.round((Number(item.total_price) - Number(item.discount_amount)) * 100) / 100,
                                                        )}
                                                        <span className="block text-xs font-normal text-green-600 dark:text-green-400">
                                                            {Number(item.discount_amount) >= Number(item.total_price)
                                                                ? "Free"
                                                                : `${formatSGD(Number(item.discount_amount))} off`}
                                                        </span>
                                                    </>
                                                ) : (
                                                    formatSGD(item.total_price)
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                            {people && people.units === null ? (
                                <p role="alert" className="border-t px-4 py-3 text-xs text-destructive">
                                    Who each pillow or bolster is for couldn&apos;t be loaded. Reload the page to try again.
                                </p>
                            ) : null}
                            <div className="border-t px-4 py-3 space-y-1.5 text-sm">
                                <div className="flex justify-between text-muted-foreground">
                                    <span>Subtotal</span>
                                    <span>{formatSGD(order.subtotal)}</span>
                                </div>
                                <div className="flex justify-between text-muted-foreground">
                                    <span>Shipping</span>
                                    <span>{formatSGD(order.shipping_amount)}</span>
                                </div>
                                {lineDiscount > 0 && (
                                    <div className="flex justify-between text-green-600 dark:text-green-400">
                                        <span>Line discounts</span>
                                        <span>-{formatSGD(lineDiscount)}</span>
                                    </div>
                                )}
                                {couponDiscount > 0 && (
                                    <div className="flex justify-between text-green-600 dark:text-green-400">
                                        <span>Discount</span>
                                        <span>-{formatSGD(couponDiscount)}</span>
                                    </div>
                                )}
                                {pointsUsed && (
                                    <div className="flex justify-between text-green-600 dark:text-green-400">
                                        <span>{pointsUsed.label}</span>
                                        <span>-{formatSGD(pointsUsed.dollars)}</span>
                                    </div>
                                )}
                                {order.tax_amount > 0 && (
                                    <div className="flex justify-between text-muted-foreground">
                                        <span>Tax</span>
                                        <span>{formatSGD(order.tax_amount)}</span>
                                    </div>
                                )}
                                <div className="flex justify-between font-semibold border-t pt-1.5 mt-1">
                                    <span>Total</span>
                                    <span>{formatSGD(order.total)}</span>
                                </div>
                                {Number(order.amount_refunded ?? 0) > 0 && (
                                    <div className="flex justify-between text-amber-600 dark:text-amber-400">
                                        <span>Refunded</span>
                                        <span>-{formatSGD(Number(order.amount_refunded))}</span>
                                    </div>
                                )}
                                {initialData?.pointsEarn ? (
                                    <p className="pt-1 text-xs text-muted-foreground">{orderEarnLine(initialData.pointsEarn)}</p>
                                ) : null}
                            </div>
                            {canEdit && canRestock && (
                                <Dialog
                                    open={restockOpen}
                                    onOpenChange={(next) => {
                                        setRestockOpen(next);
                                        if (!next) setRestockRefundId(null);
                                    }}
                                >
                                    <DialogTrigger asChild>
                                        <Button size="sm" variant="outline" className="w-full mt-3">
                                            <RotateCcw className="mr-2 h-4 w-4" />
                                            Restock returned items
                                        </Button>
                                    </DialogTrigger>
                                    <DialogContent>
                                        <DialogHeader>
                                            <DialogTitle>Restock returned items</DialogTitle>
                                        </DialogHeader>
                                        <p className="text-sm text-muted-foreground">
                                            A refund doesn&apos;t put stock back, so restock here by hand.
                                            Confirming returns each product&apos;s BOM parts to inventory.
                                        </p>
                                        <div className="space-y-3 py-2">
                                            {(order.items ?? []).map((item) => {
                                                const remaining =
                                                    item.quantity - (item.returned_quantity ?? 0);
                                                if (remaining <= 0) return null;
                                                return (
                                                    <div key={item.id} className="flex items-center gap-2">
                                                        <Label className="flex-1 text-sm truncate">
                                                            {item.product_title}
                                                            <span className="text-muted-foreground ml-1">
                                                                (max {remaining})
                                                            </span>
                                                        </Label>
                                                        <Input
                                                            type="number"
                                                            min={1}
                                                            max={remaining}
                                                            className="w-20"
                                                            placeholder="0"
                                                            value={restockQty[item.id] ?? ""}
                                                            onChange={(e) =>
                                                                setRestockQty((prev) => ({
                                                                    ...prev,
                                                                    [item.id]: e.target.value,
                                                                }))
                                                            }
                                                        />
                                                    </div>
                                                );
                                            })}
                                        </div>
                                        {actionError && restockOpen && (
                                            <p className="text-sm text-destructive">{actionError}</p>
                                        )}
                                        <DialogFooter>
                                            <Button
                                                onClick={handleRestock}
                                                disabled={restocking}
                                            >
                                                {restocking ? (
                                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                ) : (
                                                    <RotateCcw className="mr-2 h-4 w-4" />
                                                )}
                                                Confirm restock
                                            </Button>
                                        </DialogFooter>
                                    </DialogContent>
                                </Dialog>
                            )}
                        </CardContent>
                    </Card>

                    {(order.items ?? []).some(
                        (item: OrderItem) =>
                            item.customization_id ||
                            isResultOrderBuildSnapshot(item.customization_snapshot),
                    ) && (
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-base flex items-center gap-2">
                                    <ClipboardList className="h-4 w-4" />
                                    Build snapshot
                                    {order.inventory_deducted_at ? (
                                        <Badge variant="outline" className="ml-auto text-xs text-green-600 border-green-300">
                                            Inventory deducted
                                        </Badge>
                                    ) : (
                                        isSoldOrderStatus(order.status) && (
                                            <Badge variant="outline" className="ml-auto text-xs text-red-600 border-red-300">
                                                Deduction missing
                                            </Badge>
                                        )
                                    )}
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                {(order.items ?? [])
                                    .filter(
                                        (item: OrderItem) =>
                                            item.customization_id ||
                                            isResultOrderBuildSnapshot(item.customization_snapshot),
                                    )
                                    .map((item: OrderItem) => {
                                        const snapshot = item.customization_snapshot;
                                        const resultSnap = isResultOrderBuildSnapshot(snapshot)
                                            ? snapshot
                                            : null;

                                        if (resultSnap) {
                                            const assignment =
                                                resultSnap.product_type === "bolster"
                                                    ? `Length: ${resultSnap.assigned_length ?? "—"}`
                                                    : `Size ${resultSnap.assigned_size ?? "—"}, ${resultSnap.assigned_tier ?? "—"} tier`;
                                            const groups = groupBuildLinesByRole(resultSnap.build_lines);
                                            const lineResult = people?.results?.find((r) => r.id === resultSnap.result_id);

                                            return (
                                                <div key={item.id} className="rounded-lg border p-4 space-y-3 max-md:rounded-none max-md:border-0 max-md:p-0">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <div className="font-medium text-sm">
                                                                {item.product_title}
                                                                {item.variant_title ? ` (${item.variant_title})` : ""}
                                                            </div>
                                                            <UnitsFor units={unitsOf(item.id)} />
                                                        </div>
                                                        <Badge variant="secondary" className="text-xs shrink-0">
                                                            Result build
                                                        </Badge>
                                                    </div>
                                                    <div className="grid gap-2 sm:grid-cols-2 text-xs">
                                                        <div>
                                                            <span className="text-muted-foreground">Assignment</span>
                                                            <div className="font-medium capitalize">{assignment}</div>
                                                        </div>
                                                        <div>
                                                            <span className="text-muted-foreground">Filling template</span>
                                                            <div className="font-medium">
                                                                {resultSnap.filling_template_name ??
                                                                    (resultSnap.filling_template_id != null
                                                                        ? `#${resultSnap.filling_template_id}`
                                                                        : "Custom mix")}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <PlacementBreakdown
                                                        placements={resultSnap.filling_placements ?? []}
                                                        bolster={resultSnap.product_type === "bolster"}
                                                        nameOf={placedNames(resultSnap.build_lines.filter((l) => l.role === "filling"))}
                                                        open={showPlacements}
                                                        onToggle={() => setShowPlacements((v) => !v)}
                                                    />
                                                    {groups.map((group) => (
                                                        <div key={group.role}>
                                                            <div className="text-xs font-medium text-muted-foreground mb-1">
                                                                {group.label}
                                                            </div>
                                                            <div className="space-y-1">
                                                                {group.lines.map((line) => (
                                                                    <div
                                                                        key={placedKey(line)}
                                                                        className="flex justify-between text-xs gap-2"
                                                                    >
                                                                        <span>
                                                                            {withDiscountLabel(
                                                                                orderLineLabel(line, group.role === "filling"),
                                                                                line.discount,
                                                                                (n) => `$${n.toFixed(2)}`,
                                                                            )}
                                                                            {line.category ? (
                                                                                <span className="text-muted-foreground">
                                                                                    {" "}
                                                                                    ({line.category})
                                                                                </span>
                                                                            ) : null}
                                                                        </span>
                                                                        <span className="tabular-nums shrink-0">
                                                                            ×{line.quantity}
                                                                        </span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    ))}
                                                    {lineResult ? <LineResultDetails result={lineResult} /> : null}
                                                    {people && people.results === null ? (
                                                        <p role="alert" className="text-xs text-destructive">
                                                            The measurements and photos couldn&apos;t be loaded. Reload the page to try again.
                                                        </p>
                                                    ) : null}
                                                    <div className="flex flex-wrap items-center gap-3 pt-1 border-t text-xs">
                                                        <Link
                                                            href={to(`/settings/results/${resultSnap.result_id}`)}
                                                            className="text-primary hover:underline inline-flex items-center gap-1 active:opacity-60 max-md:min-h-11"
                                                        >
                                                            Open result
                                                            <ExternalLink className="h-3 w-3" />
                                                        </Link>
                                                    </div>
                                                </div>
                                            );
                                        }

                                        const staffBuild = isStaffBuildSnapshot(snapshot) ? snapshot : null;

                                        return (
                                            <div key={item.id} className="rounded-lg border p-4 space-y-3 max-md:rounded-none max-md:border-0 max-md:p-0">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="font-medium text-sm">
                                                        {item.product_title} ({item.variant_title})
                                                        {staffBuild && item.quantity > 1 ? ` × ${item.quantity}` : ""}
                                                    </div>
                                                    <Badge variant="secondary" className="text-xs shrink-0">
                                                        {staffBuild ? "Built to order" : "Customised"}
                                                    </Badge>
                                                </div>

                                                {staffBuild ? (
                                                    <div className="text-xs">
                                                        <span className="text-muted-foreground">Filling template</span>
                                                        <div className="font-medium">{staffBuildFillingLabel(staffBuild)}</div>
                                                    </div>
                                                ) : (
                                                    snapshot?.summary && (
                                                        <p className="text-sm text-muted-foreground">{snapshot.summary}</p>
                                                    )
                                                )}

                                                {staffBuild && (
                                                    <PlacementBreakdown
                                                        placements={staffBuild.filling_placements}
                                                        bolster={staffBuild.product_type === "bolster"}
                                                        nameOf={placedNames(staffBuild.filling_lines)}
                                                        open={showPlacements}
                                                        onToggle={() => setShowPlacements((v) => !v)}
                                                    />
                                                )}

                                                {snapshot?.filling_lines && snapshot.filling_lines.length > 0 && (
                                                    <div>
                                                        <div className="text-xs font-medium text-muted-foreground mb-1">Fillings</div>
                                                        <div className="flex flex-wrap gap-1">
                                                            {snapshot.filling_lines.map((fl, idx) => (
                                                                <span key={idx} className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-xs">
                                                                    {fl.quantity}x {orderLineLabel(staffBuild ? fl : { ...fl, name: fl.subtype || fl.name }, true)}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}

                                                {snapshot?.config_lines && snapshot.config_lines.length > 0 && (
                                                    <div>
                                                        <div className="text-xs font-medium text-muted-foreground mb-1">{staffBuild ? "Cover and case" : "Components"}</div>
                                                        <div className="space-y-1">
                                                            {snapshot.config_lines.map((cl, idx) => (
                                                                <div key={idx} className="flex justify-between text-xs">
                                                                    <span>{cl.name} ({cl.category})</span>
                                                                    <span>x{cl.quantity}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}

                                                {(snapshot?.total_addon_price ?? 0) > 0 && (
                                                    <div className="text-xs text-primary font-medium">
                                                        Add-on price: {formatSGD(snapshot!.total_addon_price!)}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                            </CardContent>
                        </Card>
                    )}

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base flex items-center gap-2">
                                <Clock className="h-4 w-4" />
                                Order timeline
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {timelineLoading ? (
                                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    Loading timeline…
                                </div>
                            ) : timeline.length === 0 ? (
                                <p className="text-sm text-muted-foreground">No events yet.</p>
                            ) : (
                                <ol className="relative border-l border-border ml-3 space-y-4">
                                    {timeline.map((event, index) => (
                                        <li
                                            key={event.id}
                                            className={cn(
                                                "pl-4",
                                                !showAllTimeline && index >= PHONE_TIMELINE_LIMIT && "max-md:hidden",
                                            )}
                                        >
                                            <div className="absolute -left-1.5 mt-1 h-3 w-3 rounded-full border-2 border-background bg-muted-foreground/60" />
                                            <p className="text-xs text-muted-foreground">
                                                {formatDate(event.created_at)}
                                            </p>
                                            <p className="text-sm font-medium capitalize mt-0.5">
                                                {event.event_type.replace(/_/g, " ")}
                                            </p>
                                            {event.message && (
                                                <p className="text-sm text-muted-foreground mt-0.5">
                                                    {event.message}
                                                </p>
                                            )}
                                        </li>
                                    ))}
                                </ol>
                            )}
                            {!timelineLoading && timeline.length > PHONE_TIMELINE_LIMIT && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="w-full md:hidden"
                                    onClick={() => setShowAllTimeline((v) => !v)}
                                    aria-expanded={showAllTimeline}
                                >
                                    {showAllTimeline ? "Show fewer" : `Show all ${timeline.length} events`}
                                </Button>
                            )}

                            {canEdit ? (
                            <div className="flex gap-2 pt-2 border-t">
                                <Input
                                    placeholder="Add a note to this order…"
                                    value={timelineNote}
                                    onChange={(e) => setTimelineNote(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                            e.preventDefault();
                                            addTimelineNote();
                                        }
                                    }}
                                    className="flex-1"
                                />
                                <Button
                                    size="sm"
                                    onClick={addTimelineNote}
                                    disabled={addingNote || !timelineNote.trim()}
                                >
                                    {addingNote ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                        <Send className="h-4 w-4" />
                                    )}
                                </Button>
                            </div>
                            ) : null}
                        </CardContent>
                    </Card>
                </div>

                <div className="space-y-4 max-md:contents max-md:space-y-0">
                    <Card className="max-md:-order-2">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Status</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <Badge
                                    variant={customClass ? "outline" : badgeVariant}
                                    className={customClass}
                                >
                                    {orderStatusLabel(order.status)}
                                </Badge>
                                {order.needs_attention ? <NeedsAttentionBadge /> : null}
                            </div>
                            {order.needs_attention ? (
                                <p className="text-xs text-muted-foreground">
                                    Something went wrong with this order&apos;s payment or stock. Check the order timeline for why.
                                </p>
                            ) : null}
                            <OrderJourney order={order} />
                            {canEdit ? (
                            <div className="flex gap-2 border-t pt-3">
                                <Select
                                    value={newStatus}
                                    onValueChange={(v) => setNewStatus(v as OrderStatus)}
                                >
                                    <SelectTrigger className="flex-1" aria-label="Change status">
                                        <SelectValue placeholder="Change status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectGroupLabel>Journey</SelectGroupLabel>
                                        {JOURNEY_STATUSES.map((s) => (
                                            <SelectItem key={s} value={s}>
                                                {journeyOptionLabel(s)}
                                            </SelectItem>
                                        ))}
                                        <SelectGroupLabel>Off the journey</SelectGroupLabel>
                                        {OFF_JOURNEY_STATUSES.map((s) => (
                                            <SelectItem key={s} value={s}>
                                                {orderStatusLabel(s)}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button
                                    size="sm"
                                    onClick={updateStatus}
                                    disabled={
                                        updatingStatus ||
                                        !newStatus ||
                                        newStatus === order.status
                                    }
                                >
                                    {updatingStatus ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                        "Update"
                                    )}
                                </Button>
                            </div>
                            ) : null}
                        </CardContent>
                    </Card>

                    {cardOnTop ? null : paymentLinkCard}

                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base flex items-center gap-2">
                                <User className="h-4 w-4" />
                                Customer
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2 text-sm">
                            {order.customer && (
                                <p className="font-medium">
                                    {[order.customer.first_name, order.customer.last_name]
                                        .filter(Boolean)
                                        .join(" ") || "—"}
                                </p>
                            )}
                            <div className="flex items-center gap-1.5 text-muted-foreground">
                                <Mail className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{order.email}</span>
                            </div>
                            {order.phone && (
                                <div className="flex items-center gap-1.5 text-muted-foreground">
                                    <Phone className="h-3.5 w-3.5 shrink-0" />
                                    <span>{order.phone}</span>
                                </div>
                            )}
                            {order.customer_id && (
                                <Link
                                    href={to(`/settings/customers/${order.customer_id}`)}
                                    className="text-xs text-primary hover:underline mt-1 inline-block active:opacity-60 max-md:mt-0 max-md:inline-flex max-md:min-h-11 max-md:items-center"
                                >
                                    View customer profile →
                                </Link>
                            )}
                            {order.customer_id && people ? (
                                <OtherOrders orders={people.otherOrders} href={(id) => to(`/settings/orders/${id}`)} />
                            ) : null}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base flex items-center gap-2">
                                <ClipboardList className="h-4 w-4" />
                                Linked result
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {mpConfigLoading ? (
                                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    Loading…
                                </div>
                            ) : mpConfigResponses.length > 0 ? (
                                <div className="space-y-2">
                                    {mpConfigResponses.map((r) => {
                                        const name = String((r.data as Record<string, unknown>)?.name ?? "") || "—";
                                        const size = String((r.data as Record<string, unknown>)?.online_recommended_size ?? "");
                                        const kind = String((r.data as Record<string, unknown>)?.online_recommended_kind ?? "");
                                        return (
                                            <div key={r.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-sm font-medium truncate">{name}</p>
                                                    <div className="flex items-center gap-1.5 mt-0.5">
                                                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                                            {r.source === "online_customization" ? "Online" : "In-store"}
                                                        </Badge>
                                                        {size && (
                                                            <span className="text-xs text-muted-foreground">
                                                                {kind}, {size}
                                                            </span>
                                                        )}
                                                        <Badge
                                                            variant={r.is_final && !resultAwaitsPayment(r) ? "default" : "secondary"}
                                                            className="text-[10px] px-1.5 py-0"
                                                        >
                                                            {resultAwaitsPayment(r) ? AWAITING_PAYMENT : r.is_final ? "Released" : "Active"}
                                                        </Badge>
                                                    </div>
                                                </div>
                                                <div className="flex gap-1 shrink-0">
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="min-h-11 min-w-11"
                                                        asChild
                                                    >
                                                        <Link href={to(`/settings/results/${r.id}`)}>
                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                        </Link>
                                                    </Button>
                                                    {!canEdit || resultAwaitsPayment(r) ? null : (
                                                        <Button
                                                            size="icon"
                                                            variant="ghost"
                                                            className="min-h-11 min-w-11 text-muted-foreground hover:text-destructive"
                                                            onClick={() => handleUnlinkResult(r.id)}
                                                            aria-label="Unlink result"
                                                        >
                                                            <Unlink className="h-3.5 w-3.5" />
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="text-sm text-muted-foreground">No linked result.</p>
                            )}
                            {canEdit ? (
                            <div className="flex gap-2">
                                <Dialog open={linkDialogOpen} onOpenChange={(open) => {
                                    setLinkDialogOpen(open);
                                    if (open) {
                                        setLinkSearch("");
                                        searchUnlinkedResults("");
                                    }
                                }}>
                                    <DialogTrigger asChild>
                                        <Button size="sm" variant="outline" className="flex-1">
                                            <Link2 className="mr-1.5 h-3.5 w-3.5" />
                                            Link existing
                                        </Button>
                                    </DialogTrigger>
                                    <DialogContent className="max-w-lg">
                                        <DialogHeader>
                                            <DialogTitle>Link a result</DialogTitle>
                                        </DialogHeader>
                                        <div className="space-y-3">
                                            <div className="flex gap-2">
                                                <Input
                                                    placeholder="Search by name or ID…"
                                                    value={linkSearch}
                                                    onChange={(e) => {
                                                        setLinkSearch(e.target.value);
                                                        searchUnlinkedResults(e.target.value);
                                                    }}
                                                    className="flex-1"
                                                />
                                                <Button size="icon" variant="outline" disabled={linkCandidatesLoading} onClick={() => searchUnlinkedResults(linkSearch)}>
                                                    <Search className="h-4 w-4" />
                                                </Button>
                                            </div>
                                            <div className="max-h-60 overflow-y-auto space-y-1">
                                                {linkCandidatesLoading ? (
                                                    <div className="flex items-center gap-2 py-4 justify-center text-sm text-muted-foreground">
                                                        <Loader2 className="h-4 w-4 animate-spin" />
                                                        Loading…
                                                    </div>
                                                ) : linkCandidates.length === 0 ? (
                                                    <p className="text-sm text-muted-foreground text-center py-4">
                                                        No unlinked results.
                                                    </p>
                                                ) : (
                                                    linkCandidates.map((c) => {
                                                        const cName = String((c.data as Record<string, unknown>)?.name ?? "") || "—";
                                                        return (
                                                            <button
                                                                key={c.id}
                                                                type="button"
                                                                className="w-full text-left rounded-md border p-2 hover:bg-accent transition-colors"
                                                                disabled={linking}
                                                                onClick={() => handleLinkResult(c.id)}
                                                            >
                                                                <p className="text-sm font-medium">{cName}</p>
                                                                <p className="text-xs text-muted-foreground truncate">{c.id}</p>
                                                            </button>
                                                        );
                                                    })
                                                )}
                                            </div>
                                        </div>
                                    </DialogContent>
                                </Dialog>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="flex-1"
                                    onClick={handleCreateResult}
                                    disabled={creating}
                                >
                                    {creating ? (
                                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                        <Plus className="mr-1.5 h-3.5 w-3.5" />
                                    )}
                                    Create result
                                </Button>
                            </div>
                            ) : null}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base flex items-center gap-2">
                                <MapPin className="h-4 w-4" />
                                Shipping
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2 text-sm">
                            {collectLocationOf(order.shipping_address) && (
                                <p className="font-medium">
                                    Self-collect at {collectLocationOf(order.shipping_address)!.name}: no courier.
                                    Hand it over at the studio.
                                </p>
                            )}
                            <div className="text-muted-foreground leading-relaxed">
                                <p>{order.shipping_address.recipient}</p>
                                <p>{order.shipping_address.line1}</p>
                                {order.shipping_address.line2 && (
                                    <p>{order.shipping_address.line2}</p>
                                )}
                                <p>
                                    {order.shipping_address.city}
                                    {order.shipping_address.state
                                        ? `, ${order.shipping_address.state}`
                                        : ""}{" "}
                                    {order.shipping_address.postal_code}
                                </p>
                                <p>{order.shipping_address.country}</p>
                            </div>
                            {order.tracking_number && (
                                <div className="pt-2 border-t">
                                    <p className="text-xs font-medium text-muted-foreground mb-1">
                                        Tracking
                                    </p>
                                    {order.tracking_url ? (
                                        <a
                                            href={order.tracking_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-xs text-primary hover:underline active:opacity-60 max-md:inline-flex max-md:min-h-11 max-md:items-center"
                                        >
                                            {order.tracking_number}
                                        </a>
                                    ) : (
                                        <span className="text-xs">
                                            {order.tracking_number}
                                        </span>
                                    )}
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    <Card className="max-md:-order-1">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base flex items-center gap-2">
                                <Truck className="h-4 w-4" />
                                Fulfillment
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <EasyshipFulfilment
                                order={order}
                                canEdit={canEdit}
                                onChanged={() => Promise.all([fetchOrder(), fetchTimeline()])}
                            />
                            {!canEdit && fulfilment ? null : fulfilment === "await_payment" ? (
                                <p className="text-sm text-muted-foreground">
                                    {collectLocation
                                        ? "Mark it as collected once the order is paid."
                                        : "Ship it once the order is paid."}
                                </p>
                            ) : fulfilment === "collect" ? (
                            <Dialog
                                open={collectOpen}
                                onOpenChange={(open) => {
                                    setCollectOpen(open);
                                    setCollectError(null);
                                }}
                            >
                                <DialogTrigger asChild>
                                    <Button size="sm" variant="outline" className="w-full max-md:min-h-11">
                                        <PackageCheck className="mr-2 h-4 w-4" />
                                        Mark as collected
                                    </Button>
                                </DialogTrigger>
                                <DialogContent>
                                    <DialogHeader>
                                        <DialogTitle>Mark as collected</DialogTitle>
                                        <DialogDescription>
                                            The customer has the order in hand at {collectLocation?.name ?? "the studio"}.
                                            It becomes Delivered now. No email is sent.
                                        </DialogDescription>
                                    </DialogHeader>
                                    {collectError && (
                                        <p role="alert" className="text-sm text-destructive">
                                            {collectError}
                                        </p>
                                    )}
                                    <DialogFooter>
                                        <Button variant="outline" onClick={() => setCollectOpen(false)}>
                                            Cancel
                                        </Button>
                                        <Button onClick={handleCollect} disabled={collecting}>
                                            {collecting ? (
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            ) : (
                                                <PackageCheck className="mr-2 h-4 w-4" />
                                            )}
                                            Confirm collected
                                        </Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>
                            ) : fulfilment === "ship" ? (
                            <Dialog open={fulfillOpen} onOpenChange={setFulfillOpen}>
                                <DialogTrigger asChild>
                                    <Button size="sm" variant="outline" className="w-full">
                                        <Truck className="mr-2 h-4 w-4" />
                                        Mark as shipped
                                    </Button>
                                </DialogTrigger>
                                <DialogContent>
                                    <DialogHeader>
                                        <DialogTitle>Mark as shipped</DialogTitle>
                                    </DialogHeader>
                                    <div className="space-y-4 py-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="tracking-number">
                                                Tracking number
                                            </Label>
                                            <Input
                                                id="tracking-number"
                                                placeholder="e.g. POS1234567MY"
                                                value={trackingNumber}
                                                onChange={(e) => setTrackingNumber(e.target.value)}
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="tracking-url">
                                                Tracking URL{" "}
                                                <span className="text-muted-foreground font-normal">
                                                    (optional)
                                                </span>
                                            </Label>
                                            <Input
                                                id="tracking-url"
                                                placeholder="https://…"
                                                value={trackingUrl}
                                                onChange={(e) => setTrackingUrl(e.target.value)}
                                            />
                                        </div>
                                    </div>
                                    <DialogFooter>
                                        <Button
                                            variant="outline"
                                            onClick={() => setFulfillOpen(false)}
                                        >
                                            Cancel
                                        </Button>
                                        <Button
                                            onClick={handleFulfill}
                                            disabled={fulfilling || !trackingNumber.trim()}
                                        >
                                            {fulfilling ? (
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            ) : (
                                                <Truck className="mr-2 h-4 w-4" />
                                            )}
                                            Confirm shipment
                                        </Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>
                            ) : (
                                <p className="text-sm text-muted-foreground">
                                    {order.status === "delivered" || order.delivered_at ? "Collected by the customer." : "Nothing to hand over."}
                                </p>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base flex items-center gap-2">
                                <CreditCard className="h-4 w-4" />
                                Payment
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">Method</span>
                                <span className="text-right font-medium">
                                    {paymentMethodLabel(order.payment_method)}
                                </span>
                            </div>
                            {order.payment_reference && (
                                <div className="flex justify-between gap-2">
                                    <span className="text-muted-foreground shrink-0">Reference</span>
                                    <span className="text-xs truncate text-right">
                                        {order.payment_reference}
                                    </span>
                                </div>
                            )}
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">Paid at</span>
                                <span>
                                    {order.paid_at ? formatDate(order.paid_at) : "—"}
                                </span>
                            </div>
                            {(order.inventory_deducted_at || isSoldOrderStatus(order.status)) && (
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-muted-foreground">Stock</span>
                                    {order.inventory_deducted_at ? (
                                        <span>Deducted {formatDate(order.inventory_deducted_at)}</span>
                                    ) : !canEdit ? (
                                        <span>Not deducted</span>
                                    ) : (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={handleDeductStock}
                                            disabled={deductingStock}
                                        >
                                            {deductingStock ? "Deducting…" : "Deduct stock"}
                                        </Button>
                                    )}
                                </div>
                            )}
                            {stockError && <p className="text-sm text-destructive">{stockError}</p>}
                            {Number(order.amount_refunded ?? 0) > 0 && (
                                <div className="flex justify-between">
                                    <span className="text-muted-foreground">Refunded</span>
                                    <span className="font-medium text-amber-600 dark:text-amber-400">
                                        {formatSGD(Number(order.amount_refunded))}
                                    </span>
                                </div>
                            )}
                            {isResultOrder && order.refund_request_status && (
                                <div className="rounded-md border p-3 space-y-2 text-sm">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-medium">Refund request</span>
                                        <Badge variant="secondary" className="text-xs capitalize">
                                            {order.refund_request_status}
                                        </Badge>
                                    </div>
                                    {order.refund_requested_at && (
                                        <p className="text-xs text-muted-foreground">
                                            Requested {formatDate(order.refund_requested_at)}
                                        </p>
                                    )}
                                    {order.refund_request_note && (
                                        <p className="text-xs">{order.refund_request_note}</p>
                                    )}
                                    {canEdit && pendingRefundRequest && (
                                        <>
                                            {canRefund && (
                                                <label className="flex items-start gap-2 text-xs cursor-pointer max-md:min-h-11 max-md:items-center max-md:gap-3">
                                                    <input
                                                        type="checkbox"
                                                        className="mt-0.5"
                                                        checked={returnAcknowledged}
                                                        onChange={(e) =>
                                                            setReturnAcknowledged(e.target.checked)
                                                        }
                                                    />
                                                    <span>
                                                        Customer returned the product in person
                                                    </span>
                                                </label>
                                            )}
                                            {actionError && (
                                                <p className="text-sm text-destructive">{actionError}</p>
                                            )}
                                            <div className="flex flex-col gap-2">
                                                {canRefund && (
                                                    <Button
                                                        size="sm"
                                                        className="w-full"
                                                        disabled={decidingRefund || !returnAcknowledged}
                                                        onClick={() => handleRefundRequestDecide("approve")}
                                                    >
                                                        {decidingRefund ? (
                                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                        ) : null}
                                                        Approve refund
                                                    </Button>
                                                )}
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="w-full"
                                                    disabled={decidingRefund}
                                                    onClick={() => handleRefundRequestDecide("reject")}
                                                >
                                                    Reject request
                                                </Button>
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
                            {canRefund && isResultOrder && !order.refund_request_status && (
                                <p className="text-xs text-muted-foreground pt-1">
                                    A charging mistake can be refunded below at any time. A refund
                                    for a returned customised product needs it back in person first.
                                </p>
                            )}
                            {actionError && cancelOpen && (
                                <p className="text-sm text-destructive pt-1">{actionError}</p>
                            )}
                            {canEdit && (canRecordRefund || stripeRefundable || canCancel) ? (
                            <div className="flex flex-col gap-2 pt-2 border-t">
                                {canRecordRefund && (
                                    <RecordRefundDialog
                                        orderId={order.id}
                                        paymentMethod={order.payment_method}
                                        remaining={refundableRemaining}
                                        onRecorded={() => void Promise.all([fetchOrder(), fetchTimeline()])}
                                    />
                                )}
                                {stripeRefundable && (
                                    <RefundDialog
                                        order={order}
                                        isResultOrder={isResultOrder}
                                        onRefunded={handleRefunded}
                                    />
                                )}
                                {canCancel && (
                                    <Dialog open={cancelOpen} onOpenChange={(open) => {
                                        setCancelOpen(open);
                                        if (open) setActionError(null);
                                    }}>
                                        <DialogTrigger asChild>
                                            <Button size="sm" variant="destructive" className="w-full">
                                                <Ban className="mr-2 h-4 w-4" />
                                                Cancel order
                                            </Button>
                                        </DialogTrigger>
                                        <DialogContent>
                                            <DialogHeader>
                                                <DialogTitle>Cancel order</DialogTitle>
                                            </DialogHeader>
                                            <p className="text-sm text-muted-foreground">
                                                {order.payment_reference && order.paid_at
                                                    ? "The customer gets a full refund through Stripe."
                                                    : isFreeOrder(order)
                                                      ? "This order was free, so no money moves. Restock what comes back afterwards."
                                                      : "This order is unpaid, so no money moves."}
                                            </p>
                                            {actionError && cancelOpen && (
                                                <p className="text-sm text-destructive">{actionError}</p>
                                            )}
                                            <DialogFooter>
                                                <Button
                                                    variant="destructive"
                                                    onClick={handleCancel}
                                                    disabled={cancelling}
                                                >
                                                    {cancelling ? (
                                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                    ) : (
                                                        <Ban className="mr-2 h-4 w-4" />
                                                    )}
                                                    Confirm cancel
                                                </Button>
                                            </DialogFooter>
                                        </DialogContent>
                                    </Dialog>
                                )}
                            </div>
                            ) : null}
                        </CardContent>
                    </Card>

                    {margin && (
                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-base flex items-center gap-2">
                                    <TrendingUp className="h-4 w-4" />
                                    Realized margin
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-2 text-sm">
                                <div className="flex justify-between">
                                    <span className="text-muted-foreground">Revenue (subtotal)</span>
                                    <span>{formatSGD(margin.revenue)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-muted-foreground">COGS</span>
                                    <span>{formatSGD(margin.cogs)}</span>
                                </div>
                                {margin.discount > 0 && (
                                    <div className="flex justify-between text-green-600 dark:text-green-400">
                                        <span>Discount</span>
                                        <span>-{formatSGD(margin.discount)}</span>
                                    </div>
                                )}
                                <div className="flex justify-between">
                                    <span className="text-muted-foreground">Shipping</span>
                                    <span>{formatSGD(margin.shipping)}</span>
                                </div>
                                {margin.tax > 0 && (
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">Tax</span>
                                        <span>{formatSGD(margin.tax)}</span>
                                    </div>
                                )}
                                <div className="flex justify-between font-semibold border-t pt-2 mt-1">
                                    <span>Gross margin</span>
                                    <span
                                        className={
                                            margin.gross_margin >= 0
                                                ? "text-green-600 dark:text-green-400"
                                                : "text-destructive"
                                        }
                                    >
                                        {formatSGD(margin.gross_margin)}
                                        {margin.margin_pct != null && (
                                            <span className="ml-1.5 font-normal text-muted-foreground">
                                                ({formatMarginPct(margin.margin_pct)})
                                            </span>
                                        )}
                                    </span>
                                </div>
                                {margin.net_revenue !== order.total && (
                                    <p className="text-xs text-muted-foreground pt-1">
                                        Net revenue after refunds: {formatSGD(margin.net_revenue)}
                                    </p>
                                )}
                            </CardContent>
                        </Card>
                    )}

                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base">Internal notes</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <Textarea
                                placeholder="Notes only staff can see…"
                                value={internalNotes}
                                onChange={(e) => setInternalNotes(e.target.value)}
                                rows={4}
                                className="resize-none"
                                readOnly={!canEdit}
                            />
                            {canEdit ? (
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={saveNotes}
                                disabled={savingNotes}
                                className="w-full"
                            >
                                {savingNotes ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                ) : (
                                    <Save className="mr-2 h-4 w-4" />
                                )}
                                Save notes
                            </Button>
                            ) : null}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    );
}
