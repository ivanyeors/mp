"use client";

import { useState } from "react";
import { Link2, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroupLabel, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { BolsterLengthKey, BolsterTemplate, CustomerBolsterResult, CustomerBolsterView } from "@/lib/customer-pillow/bolster";
import { BOLSTER_TEMPLATE_KEYS, formatTemplateKeys, templateKeyLabel } from "@/lib/filling-templates/keys";
import { formatAdminDateMY } from "@/lib/format/admin-date";

const NO_TEMPLATE = "none";

export function CustomerBolsterCard({
    customerId,
    bolster: initial,
    canFit,
}: {
    customerId: string;
    bolster: CustomerBolsterResult | undefined;
    canFit: boolean;
}) {
    const [bolster, setBolster] = useState<CustomerBolsterView | null>(initial ?? null);
    const [session, setSession] = useState<number | null>(null);

    if (initial === undefined) return null;
    if (bolster === null) {
        return (
            <Card>
                <CardContent className="py-4 text-sm text-muted-foreground">Could not load this customer&apos;s Mbolster.</CardContent>
            </Card>
        );
    }
    const link = bolster.link;
    if (!link && !canFit) return null;

    return (
        <Card data-section="bolster">
            <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <CardTitle className="text-base">Mbolster</CardTitle>
                    {canFit && (
                        <Button variant="outline" size="sm" onClick={() => setSession((n) => (n ?? 0) + 1)}>
                            <Link2 className="mr-1.5 h-4 w-4" aria-hidden />
                            {link ? "Change Mbolster" : "Link Mbolster"}
                        </Button>
                    )}
                </div>
                <CardDescription>
                    {link
                        ? `Linked${link.linkedBy ? ` by ${link.linkedBy}` : ""} on ${formatAdminDateMY(link.linkedAt)}.`
                        : "No Mbolster on record. Link the length and Filling Template they have to keep it here."}
                </CardDescription>
            </CardHeader>
            {link && (
                <CardContent className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary">{templateKeyLabel("bolster", link.length)}</Badge>
                        <span className="font-medium">{link.template?.name ?? "No Filling Template"}</span>
                    </div>
                    {link.template && !bolster.templates.some((t) => t.id === link.template?.id) && (
                        <p className="text-sm text-muted-foreground">{link.template.name} is no longer active in Configure.</p>
                    )}
                    {link.contents.length > 0 && (
                        <ul className="divide-y rounded-md border text-sm">
                            {link.contents.map((c) => (
                                <li key={c.label} className="flex items-center justify-between gap-3 px-3 py-2">
                                    <span>{c.label}</span>
                                    <span className="tabular-nums text-muted-foreground">× {c.count}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </CardContent>
            )}
            {canFit && session !== null && (
                <LinkBolsterDialog
                    key={session}
                    customerId={customerId}
                    bolster={bolster}
                    onClose={() => setSession(null)}
                    onSaved={(next) => {
                        setBolster(next);
                        setSession(null);
                    }}
                />
            )}
        </Card>
    );
}

function templateOption(t: BolsterTemplate) {
    return (
        <SelectItem key={t.id} value={String(t.id)} textValue={t.name}>
            <span className="flex flex-wrap items-baseline gap-x-2">
                <span>{t.name}</span>
                {t.keys.length > 0 && <span className="text-xs text-muted-foreground">{formatTemplateKeys("bolster", t.keys)}</span>}
            </span>
        </SelectItem>
    );
}

function LinkBolsterDialog({
    customerId,
    bolster,
    onClose,
    onSaved,
}: {
    customerId: string;
    bolster: CustomerBolsterView;
    onClose: () => void;
    onSaved: (next: CustomerBolsterView) => void;
}) {
    const [length, setLength] = useState<BolsterLengthKey>(bolster.link?.length ?? "medium");
    const [templateId, setTemplateId] = useState<string>(bolster.link?.template ? String(bolster.link.template.id) : NO_TEMPLATE);
    const [saving, setSaving] = useState<"link" | "unlink" | null>(null);
    const [error, setError] = useState<string | null>(null);

    const serving = bolster.templates.filter((t) => t.keys.includes(length));
    const others = bolster.templates.filter((t) => !t.keys.includes(length));
    const lengthLabel = templateKeyLabel("bolster", length);

    const send = async (kind: "link" | "unlink") => {
        setSaving(kind);
        setError(null);
        try {
            const res = await fetch(`/api/shop/customers/${customerId}/bolster`, {
                method: kind === "link" ? "PUT" : "DELETE",
                headers: kind === "link" ? { "Content-Type": "application/json" } : undefined,
                body:
                    kind === "link"
                        ? JSON.stringify({ length, fillingTemplateId: templateId === NO_TEMPLATE ? null : Number(templateId) })
                        : undefined,
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.ok) {
                setError(json?.error ?? "Could not save the Mbolster.");
                return;
            }
            onSaved(json.bolster as CustomerBolsterView);
        } catch {
            setError("Could not save the Mbolster.");
        } finally {
            setSaving(null);
        }
    };

    return (
        <Dialog open onOpenChange={(next) => !next && !saving && onClose()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{bolster.link ? "Change the Mbolster" : "Link an Mbolster"}</DialogTitle>
                    <DialogDescription>
                        The length and Filling Template of the Mbolster this customer has. Staff see it on this page. It
                        changes no Result, order or stock.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="space-y-1.5">
                        <Label htmlFor="bolster-length">Length</Label>
                        <Select value={length} onValueChange={(v) => setLength(v as BolsterLengthKey)}>
                            <SelectTrigger id="bolster-length" className="w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {BOLSTER_TEMPLATE_KEYS.map((k) => (
                                    <SelectItem key={k} value={k}>
                                        {templateKeyLabel("bolster", k)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="bolster-template">Filling Template</Label>
                        <Select value={templateId} onValueChange={setTemplateId}>
                            <SelectTrigger id="bolster-template" className="w-full">
                                <SelectValue placeholder="Choose a template" />
                            </SelectTrigger>
                            <SelectContent className="max-h-80">
                                <SelectItem value={NO_TEMPLATE} textValue="None, length only">
                                    None, length only
                                </SelectItem>
                                {serving.length > 0 && <SelectGroupLabel>Serves {lengthLabel}</SelectGroupLabel>}
                                {serving.map(templateOption)}
                                {others.length > 0 && <SelectGroupLabel>Other lengths</SelectGroupLabel>}
                                {others.map(templateOption)}
                            </SelectContent>
                        </Select>
                    </div>
                    {error && (
                        <p role="alert" className="text-sm text-destructive">
                            {error}
                        </p>
                    )}
                </div>
                <DialogFooter className="gap-2 sm:justify-between">
                    {bolster.link ? (
                        <Button variant="ghost" onClick={() => void send("unlink")} disabled={saving !== null}>
                            {saving === "unlink" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                            Remove link
                        </Button>
                    ) : (
                        <span className="max-sm:hidden" />
                    )}
                    <div className="flex flex-col-reverse gap-2 sm:flex-row">
                        <Button variant="outline" onClick={onClose} disabled={saving !== null}>
                            Cancel
                        </Button>
                        <Button onClick={() => void send("link")} disabled={saving !== null}>
                            {saving === "link" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                            Save Mbolster
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
