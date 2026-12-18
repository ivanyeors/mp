"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ExternalLink, FileText, ImageOff, Loader2, Pencil, Plus, Ruler, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FittingHistory } from "@/components/fittings/fitting-history";
import { formatAdminDateTimeMY } from "@/lib/format/admin-date";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import type { ResultFittingView } from "@/lib/fitting-import/result-fittings";
import {
    DRIVE_SLOT_LABELS,
    driveFileUrl,
    fittingFileSrc,
    fittingPhotoSrc,
    type FittingFileView,
    type FittingRecordView,
} from "@/lib/fitting-import/view";

import { STAFF_FITTING_PHOTO_LABELS, type StaffFittingPhotoView } from "@/lib/fitting-import/staff-fitting";
import { StaffFittingDialog } from "./staff-fitting-dialog";

export type CustomerFittingsResult = FittingRecordView[] | null;
export type ResultFittingsResult = ResultFittingView[] | null;

type Entry = FittingRecordView | ResultFittingView;

export function fittingsDescription(counts: { imported: number; recorded: number; results: number }): string {
    const { imported, recorded, results } = counts;
    const total = imported + recorded + results;
    const kinds = [
        { n: imported, from: "from the fitting form" },
        { n: recorded, from: "recorded by Staff" },
        { n: results, from: results === 1 ? "from a paid Result" : "from paid Results" },
    ].filter((k) => k.n > 0);
    const head = total === 1 ? "One fitting" : `${total} fittings`;
    const where =
        kinds.length === 1
            ? ` ${kinds[0].from}`
            : `, ${kinds
                  .map((k) => `${k.n} ${k.from}`)
                  .join(", ")
                  .replace(/, ([^,]*)$/, " and $1")}`;
    const profile =
        results === 0
            ? "The customer sees the same on their Profile, without the photos."
            : results === total
              ? "A paid Result's answers are not on the customer's Profile."
              : "The customer sees the same on their Profile, without the photos or the paid Results.";
    return `${head}${where}. Measurements are in inches${total > 1 ? ", with what each was at the visit before when it changed" : ""}. ${profile}`;
}

export function CustomerFittingsCard({
    customerId,
    fittings,
    fromResults,
    canFit,
    whose,
}: {
    customerId: string;
    fittings: CustomerFittingsResult | undefined;
    fromResults?: ResultFittingsResult;
    canFit: boolean;
    whose?: (f: Entry) => ReactNode;
}) {
    const [dialog, setDialog] = useState<{ session: number; fitting: FittingRecordView | null } | null>(null);
    const [removing, setRemoving] = useState<FittingRecordView | null>(null);
    const open = (fitting: FittingRecordView | null) => setDialog((d) => ({ session: (d?.session ?? 0) + 1, fitting }));

    if (fittings === undefined) return null;
    if (fittings === null) {
        return (
            <Card>
                <CardContent className="py-4 text-sm text-muted-foreground">Could not load this customer&apos;s fittings.</CardContent>
            </Card>
        );
    }
    const paid = fromResults ?? [];
    const entries: Entry[] = [...fittings, ...paid].sort((a, b) => Date.parse(b.fittedAt) - Date.parse(a.fittedAt));
    const resultsFailed = fromResults === null ? " Could not load the measurements from their paid Results." : "";
    if (entries.length === 0 && !canFit && !resultsFailed) return null;

    const add = canFit ? (
        <Button variant="outline" size="sm" onClick={() => open(null)}>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden />
            Add fitting
        </Button>
    ) : null;
    const imported = fittings.filter((f) => f.source === "google_form").length;
    const recorded = fittings.length - imported;

    return (
        <>
            {entries.length === 0 ? (
                <Card>
                    <CardHeader className="pb-3">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                            <CardTitle className="text-base flex items-center gap-2">
                                <Ruler className="h-4 w-4" aria-hidden />
                                Fitting
                            </CardTitle>
                            {add}
                        </div>
                        <CardDescription>
                            No fitting on record.{canFit ? " Add their measurements, answers and photos to keep them here." : ""}
                            {resultsFailed}
                        </CardDescription>
                    </CardHeader>
                </Card>
            ) : (
                <FittingHistory
                    fittings={entries}
                    formatDate={formatAdminDateTimeMY}
                    action={add}
                    title="Fitting"
                    description={`${fittingsDescription({ imported, recorded, results: paid.length })}${resultsFailed}`}
                    media={(f) =>
                        f.source === "staff" ? (
                            <StaffPhotos customerId={customerId} fitting={f} />
                        ) : f.source === "google_form" && f.files.length > 0 ? (
                            <Photos customerId={customerId} fitting={f} />
                        ) : null
                    }
                    footer={(f) => (
                        <>
                            {whose?.(f)}
                            {f.source === "result" ? (
                                <FromPaidResult fitting={f} />
                            ) : f.source === "staff" ? (
                                <RecordedHere fitting={f} canFit={canFit} onEdit={() => open(f)} onRemove={() => setRemoving(f)} />
                            ) : (
                                <OnTheForm fitting={f} />
                            )}
                        </>
                    )}
                />
            )}
            {canFit && dialog && (
                <StaffFittingDialog
                    key={dialog.session}
                    customerId={customerId}
                    fitting={dialog.fitting}
                    open
                    onOpenChange={(next) => !next && setDialog(null)}
                />
            )}
            {canFit && removing && (
                <RemoveFittingDialog customerId={customerId} fitting={removing} onClose={() => setRemoving(null)} />
            )}
        </>
    );
}

function FromPaidResult({ fitting }: { fitting: ResultFittingView }) {
    const locale = getLocaleFromPathname(usePathname() ?? "/") ?? DEFAULT_LOCALE;
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <Badge variant="outline" className="font-normal">
                From their Result, paid on {fitting.orderNumber ? `order ${fitting.orderNumber}` : "an order"}
            </Badge>
            <Button asChild variant="outline" size="sm">
                <Link href={withLocale(`/settings/results/${fitting.id}`, locale)}>Open Result</Link>
            </Button>
        </div>
    );
}

function RecordedHere({
    fitting,
    canFit,
    onEdit,
    onRemove,
}: {
    fitting: FittingRecordView;
    canFit: boolean;
    onEdit: () => void;
    onRemove: () => void;
}) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <Badge variant="outline" className="font-normal">
                Recorded by Staff on {formatAdminDateTimeMY(fitting.importedAt)}
            </Badge>
            {canFit && (
                <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={onEdit}>
                        <Pencil className="mr-1.5 h-4 w-4" aria-hidden />
                        Edit
                    </Button>
                    <Button variant="ghost" size="sm" onClick={onRemove}>
                        <Trash2 className="mr-1.5 h-4 w-4" aria-hidden />
                        Remove
                    </Button>
                </div>
            )}
        </div>
    );
}

function RemoveFittingDialog({ customerId, fitting, onClose }: { customerId: string; fitting: FittingRecordView; onClose: () => void }) {
    const router = useRouter();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const remove = async () => {
        setBusy(true);
        setError(null);
        try {
            const res = await fetch(`/api/settings/customers/${customerId}/fittings/${fitting.id}`, { method: "DELETE" });
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.ok) {
                setError(json?.error ?? "Could not remove the fitting.");
                return;
            }
            router.refresh();
            onClose();
        } catch {
            setError("Could not remove the fitting.");
        } finally {
            setBusy(false);
        }
    };
    return (
        <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Remove this fitting?</DialogTitle>
                    <DialogDescription>
                        The fitting of {formatAdminDateTimeMY(fitting.fittedAt)}, its answers and its photos are removed from
                        this page and from the customer&apos;s Profile. This cannot be undone.
                    </DialogDescription>
                </DialogHeader>
                {error && (
                    <p role="alert" className="text-sm text-destructive">
                        {error}
                    </p>
                )}
                <DialogFooter>
                    <Button variant="outline" onClick={onClose} disabled={busy}>
                        Cancel
                    </Button>
                    <Button variant="destructive" onClick={() => void remove()} disabled={busy}>
                        {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                        Remove fitting
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function StaffPhotos({ customerId, fitting }: { customerId: string; fitting: FittingRecordView }) {
    const [shown, setShown] = useState<StaffFittingPhotoView | null>(null);
    if (fitting.photos.length === 0) return null;
    return (
        <div className="space-y-2">
            <p className="text-xs text-muted-foreground">Photos</p>
            <ul className="grid grid-cols-2 gap-3 @md:grid-cols-3">
                {fitting.photos.map((view) => (
                    <li key={view}>
                        <button type="button" onClick={() => setShown(view)} className="group block w-full space-y-1 text-left">
                            <span className="relative block aspect-[4/3] overflow-hidden rounded-md border bg-muted">
                                <Image
                                    src={fittingPhotoSrc(customerId, fitting.id, view)}
                                    alt={STAFF_FITTING_PHOTO_LABELS[view]}
                                    fill
                                    unoptimized
                                    sizes="240px"
                                    className="object-cover transition-transform group-hover:scale-[1.02]"
                                />
                            </span>
                            <span className="block text-xs text-muted-foreground">{STAFF_FITTING_PHOTO_LABELS[view]}</span>
                        </button>
                    </li>
                ))}
            </ul>
            <Dialog open={shown !== null} onOpenChange={(o) => !o && setShown(null)}>
                <DialogContent className="sm:max-w-3xl">
                    {shown && (
                        <>
                            <DialogHeader>
                                <DialogTitle>{STAFF_FITTING_PHOTO_LABELS[shown]}</DialogTitle>
                                <DialogDescription>{formatAdminDateTimeMY(fitting.fittedAt)}</DialogDescription>
                            </DialogHeader>
                            <div className="relative h-[70vh] overflow-hidden rounded-md bg-muted">
                                <Image
                                    src={fittingPhotoSrc(customerId, fitting.id, shown)}
                                    alt={STAFF_FITTING_PHOTO_LABELS[shown]}
                                    fill
                                    unoptimized
                                    sizes="768px"
                                    className="object-contain"
                                />
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}

function Photos({ customerId, fitting }: { customerId: string; fitting: FittingRecordView }) {
    const [shown, setShown] = useState<FittingFileView | null>(null);
    return (
        <div className="space-y-2">
            <p className="text-xs text-muted-foreground">Photos and forms, from Google Drive</p>
            <ul className="grid grid-cols-2 gap-3 @md:grid-cols-3">
                {fitting.files.map((file) => (
                    <li key={file.index}>
                        <PhotoTile customerId={customerId} fittingId={fitting.id} file={file} onOpen={() => setShown(file)} />
                    </li>
                ))}
            </ul>
            <Dialog open={shown !== null} onOpenChange={(o) => !o && setShown(null)}>
                <DialogContent className="sm:max-w-3xl">
                    {shown && (
                        <>
                            <DialogHeader>
                                <DialogTitle>{DRIVE_SLOT_LABELS[shown.slot]}</DialogTitle>
                                <DialogDescription>
                                    {formatAdminDateTimeMY(fitting.fittedAt)} ·{" "}
                                    <a
                                        href={driveFileUrl(shown.fileId)}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 underline underline-offset-2"
                                    >
                                        Open in Drive <ExternalLink className="h-3 w-3" aria-hidden />
                                    </a>
                                </DialogDescription>
                            </DialogHeader>
                            <FullPreview customerId={customerId} fittingId={fitting.id} file={shown} />
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}

function PhotoTile({
    customerId,
    fittingId,
    file,
    onOpen,
}: {
    customerId: string;
    fittingId: string;
    file: FittingFileView;
    onOpen: () => void;
}) {
    const [failed, setFailed] = useState(false);
    const label = DRIVE_SLOT_LABELS[file.slot];
    if (failed) {
        return (
            <a
                href={driveFileUrl(file.fileId)}
                target="_blank"
                rel="noreferrer"
                className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1.5 rounded-md border border-dashed p-2 text-center text-xs text-muted-foreground hover:bg-muted/50"
            >
                <ImageOff className="h-5 w-5" aria-hidden />
                <span className="font-medium text-foreground">{label}</span>
                <span className="inline-flex items-center gap-1">
                    No preview · Open in Drive <ExternalLink className="h-3 w-3" aria-hidden />
                </span>
            </a>
        );
    }
    return (
        <button type="button" onClick={onOpen} className="group block w-full space-y-1 text-left">
            <span className="block aspect-[4/3] overflow-hidden rounded-md border bg-muted">
                <img
                    src={fittingFileSrc(customerId, fittingId, file.index, "thumb")}
                    alt={label}
                    loading="lazy"
                    onError={() => setFailed(true)}
                    className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]"
                />
            </span>
            <span className="block text-xs text-muted-foreground">{label}</span>
        </button>
    );
}

function FullPreview({ customerId, fittingId, file }: { customerId: string; fittingId: string; file: FittingFileView }) {
    const [failed, setFailed] = useState(false);
    const src = fittingFileSrc(customerId, fittingId, file.index, "full");
    if (failed) {
        return (
            <a
                href={src}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-md border p-3 text-sm hover:bg-muted/50"
            >
                <FileText className="h-4 w-4" aria-hidden />
                This file is not an image. Open it in a new tab.
            </a>
        );
    }
    return (
        <div className="flex max-h-[70vh] justify-center overflow-auto rounded-md bg-muted">
            <img src={src} alt={DRIVE_SLOT_LABELS[file.slot]} onError={() => setFailed(true)} className="h-auto max-w-full object-contain" />
        </div>
    );
}

function OnTheForm({ fitting: f }: { fitting: FittingRecordView }) {
    const contact = [f.nameOnForm, f.emailOnForm, f.mobileOnForm].filter(Boolean).join(" · ");
    return (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {contact && <span className="[overflow-wrap:anywhere]">On the form: {contact}</span>}
            <Badge variant="outline" className="font-normal">
                {f.matchedBy === "phone" ? "Matched by mobile" : f.createdCustomer ? "New customer from the form" : "Matched by email"}
            </Badge>
        </div>
    );
}
