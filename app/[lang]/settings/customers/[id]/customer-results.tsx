"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Banknote, MoreVertical, Receipt, Send, UserMinus, UserRound } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SLEEPER_CHOICE } from "@/lib/configurator/pillow-for-picker";
import type { Sleeper } from "@/lib/customer-pillow/people";
import type { ResultPerson } from "@/lib/customer-pillow/result-sleepers";
import type { StaffUnit } from "@/lib/customer-pillow/staff";
import type { AccountOrders } from "@/lib/ecommerce/admin/order-people";
import { formatAdminDateMY } from "@/lib/format/admin-date";
import { formatCurrency } from "@/lib/i18n/currencies";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import { resultActions, type AccountEntry } from "@/lib/results/account-queue";
import { buildSpec, productLabel } from "@/lib/results/queue-pairs";
import type { QueueTab } from "@/lib/results/queue-counts";
import type { Tone } from "@/lib/results/queue-row";
import { BUCKET_LABELS } from "@/lib/results/result-stage";
import { announceResultsChanged } from "@/lib/results/results-changed";
import { orderStatusLabel } from "@/lib/shop/order-display";
import type { OrderStatus } from "@/lib/types/ecommerce";
import { UnitsFor } from "../../orders/[id]/order-people";
import { LinkCustomerDialog } from "../../results/link-customer-dialog";
import { RecordPaidInStoreDialog } from "../../results/record-paid-in-store-dialog";
import { ResultSizingPhotosCard } from "../../results/[id]/result-sizing-photos-card";
import { UnlinkCustomerDialog } from "../../results/unlink-customer-dialog";

const TAB_LABELS: Record<QueueTab, string> = { ...BUCKET_LABELS, archived: "Archived" };

const TONE_CLASS: Record<Tone, string> = {
    plain: "text-foreground",
    muted: "text-muted-foreground",
    urgent: "font-medium text-red-700",
};

export type AccountHolder = { id: string; name: string; email: string; phone: string | null };

type Open = { kind: "link" | "unlink" | "record"; entry: AccountEntry } | null;

function choiceFor(person: ResultPerson): string {
    if ("someoneElse" in person || "newName" in person) return "other";
    return person.sleeperId === null ? "self" : `${SLEEPER_CHOICE}${person.sleeperId}`;
}

function resultName(entry: AccountEntry): string | null {
    const data = entry.entry.lead.row.data;
    const name = data && typeof data === "object" ? (data as Record<string, unknown>).name : null;
    return typeof name === "string" ? name : null;
}

async function post(url: string, body?: unknown): Promise<Record<string, unknown>> {
    const res = await fetch(url, {
        method: "POST",
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : "Couldn't do that. Try again.");
    return json ?? {};
}

export function AccountResultList({
    entries,
    holder,
    sleepers,
    units,
    personOf,
    forLine,
    canLink,
    canEditResults = false,
    canFit,
    canRecordPayment = false,
    onWhose,
}: {
    entries: AccountEntry[];
    holder: AccountHolder;
    sleepers: Sleeper[];
    units: StaffUnit[];
    personOf: (entry: AccountEntry) => ResultPerson;
    forLine?: (entry: AccountEntry) => string;
    canLink: boolean;
    canEditResults?: boolean;
    canFit: boolean;
    canRecordPayment?: boolean;
    onWhose: (unit: StaffUnit) => void;
}) {
    const router = useRouter();
    const locale = getLocaleFromPathname(usePathname() ?? "/") ?? DEFAULT_LOCALE;
    const to = (href: string) => withLocale(href, locale);
    const [open, setOpen] = useState<Open>(null);
    const [busy, setBusy] = useState<string | null>(null);

    const run = async (key: string, action: () => Promise<string>) => {
        setBusy(key);
        try {
            toast.success(await action());
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "Couldn't do that. Try again.");
        } finally {
            setBusy(null);
        }
    };

    const requestPayment = (entry: AccountEntry) => {
        const row = entry.entry.lead.row;
        return run(`pay:${row.id}`, async () => {
            const json = await post(`/api/results/${encodeURIComponent(row.id)}/request-payment`);
            if (json.emailStatus === "sent") return `Payment email sent to ${row.customer_email}`;
            if (json.emailStatus === "failed") throw new Error("Couldn't send the payment email. Open the result to copy the link.");
            return "Link ready, but there's no customer email on file.";
        });
    };

    const setArchived = (entry: AccountEntry, archived: boolean) =>
        run(`archive:${entry.entry.lead.row.id}`, async () => {
            const ids = [entry.entry.lead.row.id, ...(entry.entry.companion ? [entry.entry.companion.row.id] : [])];
            await post("/api/results/archive", { ids, archived });
            announceResultsChanged();
            router.refresh();
            return archived ? "Result archived" : "Result back in the queue";
        });

    const changed = () => {
        setOpen(null);
        announceResultsChanged();
        router.refresh();
    };

    return (
        <>
            <ul className="divide-y rounded-md border">
                {entries.map((entry) => {
                    const lead = entry.entry.lead.row;
                    const members = entry.entry.companion ? [entry.entry.lead.row, entry.entry.companion.row] : [lead];
                    const same =
                        entry.statuses.length === 2 &&
                        entry.statuses[0]!.status.text === entry.statuses[1]!.status.text &&
                        entry.statuses[0]!.status.note?.text === entry.statuses[1]!.status.note?.text;
                    const statuses = same ? entry.statuses.slice(0, 1) : entry.statuses;
                    const { payable, whoseUnit: unit, relink, unlink, recordPayment } = resultActions(entry, units, {
                        customersEdit: canLink,
                        customerFittings: canFit,
                        orders: canRecordPayment,
                    });
                    const photos = members.filter((m) => m.photos === null || (m.photos?.length ?? 0) > 0);
                    return (
                        <li key={lead.id} data-result={lead.id} className="space-y-3 px-3 py-2.5 text-sm">
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {entry.tabs.map((tab) => (
                                            <Badge key={tab} variant={tab === "to_do" ? "default" : "secondary"} data-tab={tab}>
                                                {TAB_LABELS[tab]}
                                            </Badge>
                                        ))}
                                        {members.map((m) => (
                                            <span key={m.id} className="inline-flex min-w-0 items-center gap-1.5">
                                                <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                                                    {productLabel(m)}
                                                </Badge>
                                                <span className="capitalize">{buildSpec(m) ?? "Not sized yet"}</span>
                                            </span>
                                        ))}
                                    </div>
                                    {statuses.map(({ row, status }) => (
                                        <div key={row.id} data-status={row.id}>
                                            <p className={TONE_CLASS[status.tone]}>
                                                {entry.entry.companion && !same ? (
                                                    <span className="text-muted-foreground">{productLabel(row)} · </span>
                                                ) : null}
                                                {status.linksOrder && row.order_id ? (
                                                    <Link href={to(`/settings/orders/${row.order_id}`)} className="text-primary hover:underline">
                                                        {status.text}
                                                    </Link>
                                                ) : (
                                                    status.text
                                                )}
                                            </p>
                                            {status.note ? <p className={`text-xs ${TONE_CLASS[status.note.tone]}`}>{status.note.text}</p> : null}
                                        </div>
                                    ))}
                                    <p className="text-xs text-muted-foreground">
                                        Started {formatAdminDateMY(lead.created_at)}
                                        {forLine ? ` · ${forLine(entry)}` : ""}
                                    </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                    <Button asChild size="sm" variant="secondary">
                                        <Link href={to(`/settings/results/${lead.id}`)}>Open</Link>
                                    </Button>
                                    {canEditResults || unit || relink || unlink || recordPayment ? (
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button type="button" size="icon" variant="ghost" className="min-h-9 min-w-9 max-md:min-h-11 max-md:min-w-11" aria-label="Result actions">
                                                    <MoreVertical className="h-4 w-4" />
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end" className="w-56">
                                                {canEditResults ? (
                                                    <>
                                                        <DropdownMenuItem disabled={!payable || busy !== null} onSelect={() => void requestPayment(entry)}>
                                                            <Send className="h-4 w-4" />
                                                            Request payment
                                                        </DropdownMenuItem>
                                                        {lead.status !== "assigned" ? (
                                                            <DropdownMenuLabel className="pt-0 text-[11px] font-normal text-muted-foreground">
                                                                Only an assigned build can be paid for
                                                            </DropdownMenuLabel>
                                                        ) : !lead.customer_email ? (
                                                            <DropdownMenuLabel className="pt-0 text-[11px] font-normal text-muted-foreground">
                                                                No customer email on file
                                                            </DropdownMenuLabel>
                                                        ) : null}
                                                        <DropdownMenuItem
                                                            disabled={busy !== null || entry.archiveRefusal !== null}
                                                            onSelect={() => void setArchived(entry, !entry.archived)}
                                                        >
                                                            {entry.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                                                            {entry.archived ? "Unarchive result" : "Archive result"}
                                                        </DropdownMenuItem>
                                                        {entry.archiveRefusal ? (
                                                            <DropdownMenuLabel className="pt-0 text-[11px] font-normal text-muted-foreground">
                                                                {entry.archiveRefusal}
                                                            </DropdownMenuLabel>
                                                        ) : null}
                                                    </>
                                                ) : null}
                                                {unit ? (
                                                    <DropdownMenuItem onSelect={() => onWhose(unit)}>
                                                        <UserRound className="h-4 w-4" />
                                                        Change who it&apos;s for…
                                                    </DropdownMenuItem>
                                                ) : relink ? (
                                                    <DropdownMenuItem onSelect={() => setOpen({ kind: "link", entry })}>
                                                        <UserRound className="h-4 w-4" />
                                                        Change who it&apos;s for…
                                                    </DropdownMenuItem>
                                                ) : null}
                                                {unlink ? (
                                                    <DropdownMenuItem onSelect={() => setOpen({ kind: "unlink", entry })}>
                                                        <UserMinus className="h-4 w-4" />
                                                        Unlink customer…
                                                    </DropdownMenuItem>
                                                ) : null}
                                                {recordPayment ? (
                                                    <DropdownMenuItem onSelect={() => setOpen({ kind: "record", entry })}>
                                                        <Banknote className="h-4 w-4" />
                                                        Record in-store payment…
                                                    </DropdownMenuItem>
                                                ) : null}
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    ) : null}
                                </div>
                            </div>
                            {photos.map((m) => (
                                <ResultSizingPhotosCard
                                    key={m.id}
                                    resultId={m.id}
                                    photos={m.photos ?? null}
                                    thumbnails
                                    title={members.length > 1 ? `${productLabel(m)} photos` : "Customer photos"}
                                />
                            ))}
                        </li>
                    );
                })}
            </ul>
            {open?.kind === "link" ? (
                <LinkCustomerDialog
                    resultId={open.entry.entry.lead.row.id}
                    pair={open.entry.entry.companion !== null}
                    resultName={resultName(open.entry)}
                    canNamePillows
                    preset={{
                        customer: holder,
                        holder: holder.name,
                        sleepers,
                        choice: choiceFor(personOf(open.entry)),
                    }}
                    onClose={() => setOpen(null)}
                    onLinked={changed}
                />
            ) : open?.kind === "unlink" ? (
                <UnlinkCustomerDialog resultId={open.entry.entry.lead.row.id} onClose={() => setOpen(null)} onUnlinked={changed} />
            ) : open?.kind === "record" ? (
                <RecordPaidInStoreDialog
                    resultId={open.entry.entry.lead.row.id}
                    pair={open.entry.entry.companion !== null}
                    onClose={() => setOpen(null)}
                    onRecorded={changed}
                />
            ) : null}
        </>
    );
}

export function AccountOrdersCard({ orders, canOpen }: { orders: AccountOrders | null | undefined; canOpen: boolean }) {
    const locale = getLocaleFromPathname(usePathname() ?? "/") ?? DEFAULT_LOCALE;
    if (orders === undefined) return null;
    return (
        <Card>
            <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                    <Receipt className="h-4 w-4" aria-hidden />
                    Orders
                </CardTitle>
                <CardDescription>Every order on this account, newest first, with who each pillow and bolster is for.</CardDescription>
            </CardHeader>
            <CardContent>
                {orders === null ? (
                    <p role="alert" className="text-sm text-destructive">
                        The orders couldn&apos;t be loaded. Reload the page to try again.
                    </p>
                ) : orders.orders.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No orders on this account yet.</p>
                ) : (
                    <ul className="divide-y rounded-md border">
                        {orders.orders.map((o) => (
                            <li key={o.id} data-order={o.id} className="px-3 py-2.5 text-sm">
                                <div className="flex items-baseline justify-between gap-3">
                                    <p className="min-w-0 [overflow-wrap:anywhere]">
                                        {canOpen ? (
                                            <Link href={withLocale(`/settings/orders/${o.id}`, locale)} className="font-medium text-primary hover:underline">
                                                #{o.orderNumber}
                                            </Link>
                                        ) : (
                                            <span className="font-medium">#{o.orderNumber}</span>
                                        )}
                                        <span className="text-muted-foreground">
                                            {" "}
                                            · {formatAdminDateMY(o.createdAt)} · {orderStatusLabel(o.status as OrderStatus)}
                                        </span>
                                    </p>
                                    <span className="shrink-0 tabular-nums">{formatCurrency(o.total, o.currency)}</span>
                                </div>
                                {o.units === null ? (
                                    <p role="alert" className="mt-1 text-xs text-destructive">
                                        Who each pillow is for couldn&apos;t be loaded.
                                    </p>
                                ) : (
                                    <UnitsFor units={o.units} withProduct />
                                )}
                            </li>
                        ))}
                    </ul>
                )}
                {orders?.olderNotShown ? <p className="mt-2 text-xs text-muted-foreground">Showing the latest 50 orders.</p> : null}
            </CardContent>
        </Card>
    );
}
