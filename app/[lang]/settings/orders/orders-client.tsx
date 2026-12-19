"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
    Package,
    DollarSign,
    ShoppingCart,
    Clock,
    TrendingUp,
    Search,
    Loader2,
    Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    Pagination,
    PaginationContent,
    PaginationEllipsis,
    PaginationItem,
    PaginationLink,
    PaginationNext,
    PaginationPrevious,
} from "@/components/ui/pagination";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import { formatCurrency } from "@/lib/i18n/currencies";
import { formatAdminDateTimeMY } from "@/lib/format/admin-date";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import type { Order, OrderMargin, OrderStatus } from "@/lib/types/ecommerce";
import { InfoTip } from "@/components/ui/info-tip";
import { StatTile } from "@/components/settings/stat-tile";
import { MobileList, MobileListRow } from "@/components/settings/mobile-list";
import { EmptyState } from "@/components/settings/empty-state";
import { orderStatusLabel } from "@/lib/shop/order-display";
import { CreateOrderDialog } from "@/app/[lang]/settings/customers/[id]/create-order-dialog";
import {
    openOrderCustomer,
    ORDER_DRAFT_SCOPE,
    orderDraftKey,
    readOrderDraft,
    type OrderCustomerRef,
} from "@/app/[lang]/settings/customers/[id]/order-draft";
import { DraftNotice } from "@/components/spatial/draft-notice";
import { useDraftKeys } from "@/hooks/use-autosave-draft";
import { useOncePerKey } from "@/hooks/use-once-per-key";
import { clearDraft } from "@/lib/editor-drafts";
import { OrderCustomerDialog } from "./order-customer-dialog";
import { NeedsAttentionBadge } from "./needs-attention-badge";
import {
    IN_PROGRESS,
    IN_PROGRESS_LABEL,
    ORDER_FILTER_STATUSES,
    type OrderStatusFilter,
} from "@/lib/ecommerce/order-status-filter";

type DashboardStats = {
    total_orders: number;
    revenue: number;
    avg_order_value: number;
    pending_orders: number;
    total_gross_margin?: number | null;
    avg_margin_pct?: number | null;
};

type OrderRow = Order & {
    items_count?: number;
    margin?: Pick<OrderMargin, "gross_margin" | "margin_pct"> | null;
    partner_id?: string | null;
    ref_code?: string | null;
    build_spec?: string | null;
};

export type AttentionFilter = "off" | "all" | "paid";
export type OrdersFilters = { attention: AttentionFilter; custom: boolean; status: OrderStatusFilter };

export const ATTENTION_PARAM: Record<AttentionFilter, string | null> = { off: null, all: "1", paid: "paid" };

export type OrdersInitialData = {
    dashboard: {
        ok: true;
        stats: {
            total_orders: number;
            revenue: number;
            avg_order_value: number;
            total_revenue: number;
            average_order_value: number;
            pending_orders: number;
            total_gross_margin?: number;
            avg_margin_pct?: number | null;
        };
    } | null;
    list: {
        ok: true;
        rows: OrderRow[];
        total: number;
        page: number;
        limit: number;
    } | null;
};

const LIMIT = 20;

function formatSGD(amount: number): string {
    return formatCurrency(amount);
}

function formatDate(dateStr: string): string {
    return formatAdminDateTimeMY(dateStr);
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


function toDashboardStats(s: {
    total_orders?: number;
    revenue?: number;
    total_revenue?: number;
    avg_order_value?: number;
    average_order_value?: number;
    pending_orders?: number;
    total_gross_margin?: number | null;
    avg_margin_pct?: number | null;
}): DashboardStats {
    return {
        total_orders: s.total_orders ?? 0,
        revenue: s.total_revenue ?? s.revenue ?? 0,
        avg_order_value: s.average_order_value ?? s.avg_order_value ?? 0,
        pending_orders: s.pending_orders ?? 0,
        total_gross_margin: s.total_gross_margin ?? null,
        avg_margin_pct: s.avg_margin_pct ?? null,
    };
}

export default function SettingsOrdersPage({
    initialData,
    initialFilters = { attention: "off", custom: false, status: "all" },
    canSeeCost,
    canCreateOrder = false,
    canCreateCustomer = false,
}: {
    initialData?: OrdersInitialData;
    initialFilters?: OrdersFilters;
    canSeeCost: boolean;
    canCreateOrder?: boolean;
    canCreateCustomer?: boolean;
}) {
    const pathname = usePathname() ?? "/";
    const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
    const to = (href: string) => withLocale(href, locale);
    const router = useRouter();

    const [search, setSearch] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<string>(initialFilters.status);
    const [customOnly, setCustomOnly] = useState(initialFilters.custom);
    const [attention, setAttention] = useState<AttentionFilter>(initialFilters.attention);
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [page, setPage] = useState(1);
    const dateRangeError =
        dateFrom && dateTo && dateFrom > dateTo
            ? "From date must be on or before To date."
            : null;

    const [orders, setOrders] = useState<OrderRow[]>(initialData?.list?.rows ?? []);
    const [total, setTotal] = useState(initialData?.list?.total ?? 0);
    const [loading, setLoading] = useState(!initialData?.list);

    const [stats, setStats] = useState<DashboardStats | null>(
        initialData?.dashboard ? toDashboardStats(initialData.dashboard.stats) : null,
    );
    const [statsLoading, setStatsLoading] = useState(!initialData?.dashboard);
    const [statsReload, setStatsReload] = useState(0);
    const [newOrder, setNewOrder] = useState<"customer" | OrderCustomerRef | null>(null);
    const draftIds = useDraftKeys(ORDER_DRAFT_SCOPE);
    const keptOrders =
        canCreateOrder && newOrder === null
            ? [...draftIds].flatMap((id) => {
                  const kept = readOrderDraft(id);
                  return kept ? [{ customer: kept.draft.customer, savedAt: kept.savedAt }] : [];
              })
            : [];
    useOncePerKey(canCreateOrder ? "reopen" : null, () => {
        const customer = openOrderCustomer();
        if (customer) setNewOrder(customer);
    });

    const skipStatsFetch = useRef(Boolean(initialData?.dashboard));
    const skipOrdersFetch = useRef(Boolean(initialData?.list));
    const summaryStats = dateRangeError ? null : stats;
    const summaryStatsLoading = dateRangeError ? false : statsLoading;

    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => {
            setDebouncedSearch(search);
            setPage(1);
        }, 350);
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
        };
    }, [search]);

    useEffect(() => {
        if (skipStatsFetch.current) {
            skipStatsFetch.current = false;
            return;
        }
        if (dateRangeError) return;

        const params = new URLSearchParams();
        if (dateFrom) params.set("date_from", dateFrom);
        if (dateTo) params.set("date_to", dateTo);
        let cancelled = false;
        fetch(`/api/shop/orders/dashboard?${params.toString()}`)
            .then((r) => r.json())
            .then((json) => {
                if (cancelled) return;
                setStats(toDashboardStats(json.stats ?? json));
            })
            .catch(() => {})
            .finally(() => {
                if (!cancelled) setStatsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [dateFrom, dateTo, dateRangeError, statsReload]);

    const latestOrdersRequest = useRef(0);
    const fetchOrders = useCallback(async () => {
        const request = ++latestOrdersRequest.current;
        if (dateRangeError) {
            setOrders([]);
            setTotal(0);
            setLoading(false);
            return;
        }

        setLoading(true);
        const params = new URLSearchParams();
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (statusFilter !== "all") params.set("status", statusFilter);
        if (customOnly) params.set("custom", "1");
        const attentionParam = ATTENTION_PARAM[attention];
        if (attentionParam) params.set("attention", attentionParam);
        if (dateFrom) params.set("date_from", dateFrom);
        if (dateTo) params.set("date_to", dateTo);
        params.set("page", String(page));
        params.set("limit", String(LIMIT));

        let rows: OrderRow[] = [];
        let count = 0;
        try {
            const res = await fetch(`/api/shop/orders?${params.toString()}`);
            const json = await res.json();
            rows = json.rows ?? [];
            count = json.total ?? 0;
        } catch {}
        if (request !== latestOrdersRequest.current) return;
        setOrders(rows);
        setTotal(count);
        setLoading(false);
    }, [debouncedSearch, statusFilter, customOnly, attention, dateFrom, dateTo, dateRangeError, page]);

    useEffect(() => {
        if (skipOrdersFetch.current) {
            skipOrdersFetch.current = false;
            return;
        }
        fetchOrders();
    }, [fetchOrders]);

    const changeStatus = (value: string) => {
        if (value === statusFilter) return;
        setStatusFilter(value);
        setPage(1);
    };

    const toggleCustom = () => {
        setCustomOnly((on) => !on);
        setPage(1);
    };
    const toggleAttention = () => {
        setAttention((on) => (on === "off" ? "all" : "off"));
        setPage(1);
    };

    const totalPages = Math.ceil(total / LIMIT);

    const buildPageNumbers = (): (number | "ellipsis")[] => {
        if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
        const pages: (number | "ellipsis")[] = [1];
        if (page > 3) pages.push("ellipsis");
        for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) {
            pages.push(i);
        }
        if (page < totalPages - 2) pages.push("ellipsis");
        pages.push(totalPages);
        return pages;
    };

    return (
        <div className="space-y-4 md:space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <h1 className="text-2xl font-semibold tracking-tight">Orders</h1>
                  <InfoTip label="About Orders">
                    <p>View and manage all customer orders.</p>
                  </InfoTip>
                </div>
                {canCreateOrder ? (
                    <Button onClick={() => setNewOrder("customer")}>
                        <Plus className="h-4 w-4" />
                        Create order
                    </Button>
                ) : null}
            </div>

            {keptOrders.length > 0 ? (
                <div className="space-y-2">
                    {keptOrders.map(({ customer, savedAt }) => (
                        <DraftNotice
                            key={customer.id}
                            kind="waiting"
                            what={`order for ${customer.name}`}
                            savedAt={savedAt}
                            onRestore={() => setNewOrder(customer)}
                            onDiscard={() => clearDraft(orderDraftKey(customer.id))}
                        />
                    ))}
                </div>
            ) : null}

            <div className={`grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-4 ${canSeeCost ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
                <StatTile
                    icon={ShoppingCart}
                    label="Total orders"
                    value={summaryStats ? String(summaryStats.total_orders) : "—"}
                    loading={summaryStatsLoading}
                />
                <StatTile
                    icon={DollarSign}
                    label="Revenue"
                    value={summaryStats ? formatSGD(summaryStats.revenue) : "—"}
                    loading={summaryStatsLoading}
                />
                <StatTile
                    icon={TrendingUp}
                    label="Avg order value"
                    value={summaryStats ? formatSGD(summaryStats.avg_order_value) : "—"}
                    loading={summaryStatsLoading}
                />
                {canSeeCost && !summaryStatsLoading && summaryStats && (
                    <StatTile
                        icon={TrendingUp}
                        label="Gross margin"
                        value={
                            <>
                                {formatSGD(summaryStats.total_gross_margin ?? 0)}
                                {summaryStats.avg_margin_pct != null && (
                                    <span className="ml-1 text-xs font-normal text-muted-foreground">
                                        ({formatMarginPct(summaryStats.avg_margin_pct)} avg)
                                    </span>
                                )}
                            </>
                        }
                    />
                )}
                <StatTile
                    icon={Clock}
                    label="Pending orders"
                    value={summaryStats ? String(summaryStats.pending_orders) : "—"}
                    loading={summaryStatsLoading}
                />
            </div>

            <div className="space-y-4 md:space-y-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <div className="relative w-full sm:flex-1 sm:min-w-[200px] sm:max-w-sm">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    <Input
                        placeholder="Search by order # or email…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="pl-9"
                    />
                </div>

                <Select value={statusFilter} onValueChange={changeStatus}>
                    <SelectTrigger className="w-full sm:w-44">
                        <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">All statuses</SelectItem>
                        <SelectItem value={IN_PROGRESS}>{IN_PROGRESS_LABEL}</SelectItem>
                        {ORDER_FILTER_STATUSES.map((s) => (
                            <SelectItem key={s} value={s}>
                                {orderStatusLabel(s)}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>

                <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
                    <Button
                        type="button"
                        variant={customOnly ? "default" : "outline"}
                        aria-pressed={customOnly}
                        onClick={toggleCustom}
                    >
                        Custom builds
                    </Button>
                    <Button
                        type="button"
                        variant={attention === "off" ? "outline" : "default"}
                        aria-pressed={attention !== "off"}
                        onClick={toggleAttention}
                    >
                        {attention === "paid" ? "Needs attention: paid only" : "Needs attention"}
                    </Button>
                </div>

                <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-row sm:items-center">
                    <Input
                        type="date"
                        value={dateFrom}
                        onChange={(e) => {
                            setDateFrom(e.target.value);
                            setPage(1);
                            setStatsLoading(true);
                        }}
                        max={dateTo || undefined}
                        className="w-full sm:w-40"
                        aria-label="From date"
                    />
                    <span className="text-muted-foreground text-sm hidden sm:inline">to</span>
                    <Input
                        type="date"
                        value={dateTo}
                        onChange={(e) => {
                            setDateTo(e.target.value);
                            setPage(1);
                            setStatsLoading(true);
                        }}
                        min={dateFrom || undefined}
                        className="w-full sm:w-40"
                        aria-label="To date"
                    />
                </div>
                {dateRangeError && (
                    <p role="alert" className="basis-full text-sm text-destructive">
                        {dateRangeError}
                    </p>
                )}
            </div>

            {loading ? (
                <div className="flex items-center justify-center py-12 md:py-24">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
            ) : orders.length === 0 ? (
                <EmptyState icon={Package}>
                    {debouncedSearch || statusFilter !== "all" || customOnly || attention !== "off" || dateFrom || dateTo
                        ? "No orders match your filters."
                        : "No orders yet."}
                </EmptyState>
            ) : (
                <>
                <MobileList>
                    {orders.map((order) => {
                        const customClass = orderStatusBadgeClass(order.status);
                        const variant = orderStatusBadgeVariant(order.status);
                        return (
                            <MobileListRow
                                key={order.id}
                                href={to(`/settings/orders/${order.id}`)}
                            >
                                <div className="flex items-baseline justify-between gap-3">
                                    <span className="truncate text-sm font-semibold">
                                        #{order.order_number}
                                    </span>
                                    <span className="shrink-0 text-sm font-medium tabular-nums">
                                        {formatSGD(order.total)}
                                    </span>
                                </div>
                                <p className="truncate text-sm text-muted-foreground">
                                    {order.shipping_address?.recipient || order.email}
                                </p>
                                {order.build_spec ? (
                                    <p className="truncate text-xs text-muted-foreground">{order.build_spec}</p>
                                ) : null}
                                <div className="mt-1 flex min-w-0 items-center gap-2">
                                    <Badge
                                        variant={customClass ? "outline" : variant}
                                        className={customClass}
                                    >
                                        {orderStatusLabel(order.status)}
                                    </Badge>
                                    {order.needs_attention ? <NeedsAttentionBadge /> : null}
                                    {order.partner_id && (
                                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                            Partner
                                        </Badge>
                                    )}
                                    <span className="truncate text-xs text-muted-foreground">
                                        {formatDate(order.created_at)}
                                    </span>
                                </div>
                            </MobileListRow>
                        );
                    })}
                </MobileList>
                <div className="hidden overflow-hidden rounded-xl border md:block">
                    <Table>
                        <TableHeader>
                            <TableRow className="bg-muted/50 hover:bg-muted/50">
                                <TableHead className="px-4">Order #</TableHead>
                                <TableHead className="px-4 hidden sm:table-cell">Date</TableHead>
                                <TableHead className="px-4 hidden md:table-cell">Customer</TableHead>
                                <TableHead className="px-4">Status</TableHead>
                                <TableHead className="px-4 hidden lg:table-cell text-right">Items</TableHead>
                                {canSeeCost && (
                                    <TableHead className="px-4 hidden xl:table-cell text-right">Margin</TableHead>
                                )}
                                <TableHead className="px-4 text-right">Total</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {orders.map((order) => {
                                const customClass = orderStatusBadgeClass(order.status);
                                const variant = orderStatusBadgeVariant(order.status);
                                const itemCount = order.items_count ?? 0;

                                return (
                                    <TableRow
                                        key={order.id}
                                        className="cursor-pointer transition-colors"
                                        onClick={() =>
                                            router.push(to(`/settings/orders/${order.id}`))
                                        }
                                    >
                                        <TableCell className="px-4 py-3">
                                            <span className="font-bold text-sm">
                                                #{order.order_number}
                                            </span>
                                            {order.build_spec ? (
                                                <span className="block text-xs text-muted-foreground">
                                                    {order.build_spec}
                                                </span>
                                            ) : null}
                                        </TableCell>
                                        <TableCell className="px-4 hidden sm:table-cell text-sm text-muted-foreground whitespace-nowrap">
                                            {formatDate(order.created_at)}
                                        </TableCell>
                                        <TableCell className="px-4 hidden md:table-cell text-sm text-muted-foreground">
                                            {order.email}
                                        </TableCell>
                                        <TableCell className="px-4">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <Badge
                                                    variant={customClass ? "outline" : variant}
                                                    className={customClass}
                                                >
                                                    {orderStatusLabel(order.status)}
                                                </Badge>
                                                {order.needs_attention ? <NeedsAttentionBadge /> : null}
                                                {order.partner_id && (
                                                    <Badge
                                                        variant="outline"
                                                        className="text-[10px] px-1.5 py-0"
                                                        title={order.ref_code ? `Referral: ${order.ref_code}` : "Partner-referred"}
                                                    >
                                                        Partner
                                                    </Badge>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="px-4 hidden lg:table-cell text-right text-sm text-muted-foreground">
                                            {itemCount}
                                        </TableCell>
                                        {canSeeCost && (
                                            <TableCell className="px-4 hidden xl:table-cell text-right text-sm text-muted-foreground">
                                                {order.margin?.gross_margin != null ? (
                                                    <span>
                                                        {formatSGD(order.margin.gross_margin)}
                                                        {order.margin.margin_pct != null && (
                                                            <span className="block text-xs">
                                                                {formatMarginPct(order.margin.margin_pct)}
                                                            </span>
                                                        )}
                                                    </span>
                                                ) : (
                                                    "—"
                                                )}
                                            </TableCell>
                                        )}
                                        <TableCell className="px-4 text-right text-sm font-medium">
                                            {formatSGD(order.total)}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>
                </>
            )}

            {totalPages > 1 && (
                <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
                    <p className="text-sm text-muted-foreground">
                        Showing {(page - 1) * LIMIT + 1} to {Math.min(page * LIMIT, total)} of{" "}
                        {total} order{total !== 1 ? "s" : ""}
                    </p>
                    <Pagination className="w-auto mx-0">
                        <PaginationContent>
                            <PaginationItem>
                                <PaginationPrevious
                                    href="#"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        if (page > 1) setPage(page - 1);
                                    }}
                                    aria-disabled={page <= 1}
                                    className={page <= 1 ? "pointer-events-none opacity-50" : ""}
                                />
                            </PaginationItem>
                            {buildPageNumbers().map((item, idx) =>
                                item === "ellipsis" ? (
                                    <PaginationItem key={`ellipsis-${idx}`}>
                                        <PaginationEllipsis />
                                    </PaginationItem>
                                ) : (
                                    <PaginationItem key={item}>
                                        <PaginationLink
                                            href="#"
                                            isActive={item === page}
                                            onClick={(e) => {
                                                e.preventDefault();
                                                setPage(item);
                                            }}
                                        >
                                            {item}
                                        </PaginationLink>
                                    </PaginationItem>
                                )
                            )}
                            <PaginationItem>
                                <PaginationNext
                                    href="#"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        if (page < totalPages) setPage(page + 1);
                                    }}
                                    aria-disabled={page >= totalPages}
                                    className={
                                        page >= totalPages ? "pointer-events-none opacity-50" : ""
                                    }
                                />
                            </PaginationItem>
                        </PaginationContent>
                    </Pagination>
                </div>
            )}
            </div>

            {newOrder === "customer" ? (
                <OrderCustomerDialog
                    canCreateCustomer={canCreateCustomer}
                    onClose={() => setNewOrder(null)}
                    onPicked={setNewOrder}
                />
            ) : newOrder ? (
                <CreateOrderDialog
                    key={newOrder.id}
                    open
                    onOpenChange={(open) => {
                        if (!open) setNewOrder(null);
                    }}
                    customerId={newOrder.id}
                    customerName={newOrder.name}
                    customerEmail={newOrder.email}
                    ordersHref={(orderId) => to(`/settings/orders/${orderId}`)}
                    onCreated={() => {
                        setStatsReload((n) => n + 1);
                        void fetchOrders();
                    }}
                    onChangeCustomer={() => setNewOrder("customer")}
                />
            ) : null}
        </div>
    );
}

