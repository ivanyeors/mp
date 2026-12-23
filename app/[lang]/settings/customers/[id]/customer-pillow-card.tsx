"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BedDouble, Eye, EyeOff, Link2, Loader2, Pencil, RefreshCw, TriangleAlert, UserRound } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroupLabel, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PillowContents, PillowXray } from "@/components/customer-pillow/pillow-drawing";
import { DraftNotice } from "@/components/spatial/draft-notice";
import { useDraftSavedAt } from "@/hooks/use-autosave-draft";
import { clearDraft, readDraft } from "@/lib/editor-drafts";
import { formatAdminDateMY } from "@/lib/format/admin-date";
import { formatTemplateKeys, PILLOW_TEMPLATE_KEYS } from "@/lib/filling-templates/keys";
import { rowsToPillowPlacements } from "@/lib/spatial-fillings/core";
import type { MatchableTemplate, PillowSizeKey } from "@/lib/customer-pillow/match";
import { matchNotices } from "@/lib/customer-pillow/notices";
import type { Sleeper } from "@/lib/customer-pillow/people";
import { pillowGuideOffered } from "@/lib/customer-pillow/sheet";
import {
    guideFor,
    holderName,
    resultUnit,
    linkDialogView,
    personName,
    personOptions,
    readjustDraftKey,
    reopensDraft,
    sleepersOf,
    unitsFor,
    unnamedUnits,
    type PersonPick,
    type StaffPeople,
    type StaffPeopleResult,
    type StaffUnit,
} from "@/lib/customer-pillow/staff";
import { customerFacingPillow, type CustomerPillowView } from "@/lib/customer-pillow/view";
import type { FittingAnswersView, FittingRecordView } from "@/lib/fitting-import/view";
import { PillowSheetButton } from "@/components/customer-pillow/pillow-sheet-button";
import type { FillingItem } from "@/components/configurator/staff-assist-panel";
import { accountEntries, entryPerson, isPersons, type AccountEntry, type AccountQueue } from "@/lib/results/account-queue";
import { CustomerFittingsCard, type CustomerFittingsResult, type ResultFittingsResult } from "./customer-fittings-card";
import { AccountResultList } from "./customer-results";

const ReadjustDialog = dynamic(() => import("./customer-pillow-readjust").then((m) => m.ReadjustDialog), { ssr: false });

const NO_TEMPLATE = "none";
const HOLDER = "holder";
const SOMEONE_NEW = "new";

type CustomerNames = { first_name: string | null; last_name: string | null; email?: string | null; phone?: string | null };

type Whose =
    | { kind: "unit"; unit: StaffUnit }
    | { kind: "fitting"; fitting: FittingRecordView }
    | { kind: "name"; sleeper: Sleeper };

export function CustomerPillowCard({
    customerId,
    people: initial,
    canEdit,
    customer,
    fittings,
    resultFittings,
    results,
    canLinkResults = false,
    canEditResults = false,
    canRecordPayments = false,
}: {
    customerId: string;
    people: StaffPeopleResult | undefined;
    canEdit: boolean;
    customer: CustomerNames;
    fittings: CustomerFittingsResult | undefined;
    resultFittings?: ResultFittingsResult;
    results?: AccountQueue | null;
    canLinkResults?: boolean;
    canEditResults?: boolean;
    canRecordPayments?: boolean;
}) {
    const [people, setPeople] = useState<StaffPeople | null>(initial ?? null);
    const [served, setServed] = useState(initial);
    if (served !== initial) {
        setServed(initial);
        setPeople(initial ?? null);
    }
    const [whose, setWhose] = useState<Whose | null>(null);
    const [catalog, setCatalog] = useState<FillingItem[] | null>(null);
    const holder = holderName(customer);
    const sleepers = people ? sleepersOf(people) : [];
    const fittingList = fittings ?? [];
    const paidResults = resultFittings ?? [];

    if (initial === undefined)
        return <CustomerFittingsCard customerId={customerId} fittings={fittings} fromResults={resultFittings} canFit={canEdit} />;
    const entries = results ? accountEntries(results.rows) : [];
    const accountHolder = { id: customerId, name: holder, email: customer.email ?? "", phone: customer.phone ?? null };
    const resultList = (shown: AccountEntry[], units: StaffUnit[], forLine?: (entry: AccountEntry) => string) =>
        shown.length > 0 ? (
            <div className="space-y-2">
                <p className="text-sm font-medium">Results</p>
                <AccountResultList
                    entries={shown}
                    holder={accountHolder}
                    sleepers={sleepers}
                    units={units}
                    personOf={(entry) => entryPerson(entry, units, sleepers)}
                    forLine={forLine}
                    canLink={canLinkResults}
                    canEditResults={canEditResults}
                    canFit={canEdit}
                    canRecordPayment={canRecordPayments}
                    onWhose={(unit) => setWhose({ kind: "unit", unit })}
                />
            </div>
        ) : null;
    const resultsNote = results === null || results?.olderNotShown ? <ResultsNote failed={results === null} /> : null;

    if (people === null) {
        return (
            <>
                <CustomerFittingsCard customerId={customerId} fittings={fittings} fromResults={resultFittings} canFit={canEdit} />
                <Card>
                    <CardContent className="py-4 text-sm text-muted-foreground">Could not load this customer&apos;s pillow.</CardContent>
                </Card>
                {entries.length > 0 || resultsNote ? (
                    <Card>
                        <CardContent className="space-y-3 py-4">
                            {resultList(entries, [])}
                            {resultsNote}
                        </CardContent>
                    </Card>
                ) : null}
            </>
        );
    }

    const replacePillow = (next: CustomerPillowView) =>
        setPeople((prev) =>
            prev
                ? {
                      ...prev,
                      pillows: prev.pillows.map((p) => ((p.sleeper?.id ?? null) === (next.sleeper?.id ?? null) ? next : p)) as StaffPeople["pillows"],
                  }
                : prev,
        );
    const unnamed = unnamedUnits(people.units);
    const named = sleepers.length > 0;
    const unitOfResult = (resultId: string) => resultUnit(people.units, resultId);
    const measuredFor: Record<string, string | null> = {
        ...people.fittingSleepers,
        ...Object.fromEntries(paidResults.map((f) => [f.id, unitOfResult(f.id)?.sleeperId ?? null])),
    };
    const measured: FittingAnswersView[] = [...fittingList, ...paidResults.filter((f) => !unitOfResult(f.id)?.forSomeoneUnnamed)];
    const personOf = (entry: AccountEntry) => entryPerson(entry, people.units, sleepers);
    const someoneElse = entries.filter((e) => !("sleeperId" in personOf(e)));
    const forSomeoneElse = (entry: AccountEntry) => {
        const person = personOf(entry);
        return "newName" in person ? `For ${person.newName}, not on this account yet` : "For someone else, not named yet";
    };

    return (
        <>
            <CustomerFittingsCard
                customerId={customerId}
                fittings={fittings}
                fromResults={resultFittings}
                canFit={canEdit}
                whose={(f) => {
                    const unit = f.source === "result" ? unitOfResult(f.id) : null;
                    const change =
                        f.source !== "result" ? () => setWhose({ kind: "fitting", fitting: f }) : unit ? () => setWhose({ kind: "unit", unit }) : null;
                    return (
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                            {unit?.forSomeoneUnnamed ? (
                                <span>For someone else, not named yet</span>
                            ) : (
                                <span>
                                    For <span className="font-medium">{personName(holder, sleepers, measuredFor[f.id] ?? null)}</span>
                                </span>
                            )}
                            {canEdit && change && (
                                <Button variant="outline" size="sm" className="h-7" onClick={change}>
                                    Change
                                </Button>
                            )}
                        </div>
                    );
                }}
            />
            {people.pillows.map((pillow, position) => {
                const sleeper = pillow.sleeper;
                const guide = guideFor(sleeper, customer, measured, measuredFor, position);
                return (
                    <PersonPillowCard
                        key={sleeper?.id ?? HOLDER}
                        customerId={customerId}
                        title={named ? (sleeper?.name ?? holder) : null}
                        pillow={pillow}
                        canEdit={canEdit}
                        guideCustomer={guide.customer}
                        guideFittings={guide.fittings}
                        guideFileTag={guide.fileTag}
                        pillows={people.pillows}
                        earlierDraftKeys={people.pillows
                            .slice(0, position)
                            .map((p) => readjustDraftKey(customerId, p.sleeper?.id ?? null))
                            .join("\n")}
                        holder={holder}
                        sleepers={sleepers}
                        units={unitsFor(people.units, sleeper?.id ?? null)}
                        results={resultList(
                            entries.filter((e) => isPersons(personOf(e), sleeper?.id ?? null)),
                            people.units,
                        )}
                        onPeople={setPeople}
                        onPillow={replacePillow}
                        onWhose={setWhose}
                        catalog={catalog}
                        onCatalog={setCatalog}
                    />
                );
            })}
            {(unnamed.length > 0 || someoneElse.length > 0) && (
                <Card data-person="someone-else">
                    <CardHeader className="pb-3">
                        <CardTitle className="text-base flex items-center gap-2">
                            <UserRound className="h-4 w-4" aria-hidden />
                            Not yet named
                        </CardTitle>
                        <CardDescription>
                            For someone else, and not yet a name on this account. Each shows under that person once named.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {unnamed.length > 0 && (
                            <UnitList units={unnamed} holder={holder} sleepers={sleepers} canEdit={canEdit} onWhose={setWhose} />
                        )}
                        {resultList(someoneElse, people.units, forSomeoneElse)}
                    </CardContent>
                </Card>
            )}
            {resultsNote}
            {canEdit && whose && (
                <WhoseDialog
                    key={whose.kind === "unit" ? `${whose.unit.orderItemId}#${whose.unit.unit}` : whose.kind === "fitting" ? whose.fitting.id : whose.sleeper.id}
                    customerId={customerId}
                    whose={whose}
                    holder={holder}
                    sleepers={sleepers}
                    current={
                        whose.kind === "unit"
                            ? whose.unit.forSomeoneUnnamed
                                ? undefined
                                : whose.unit.sleeperId
                            : whose.kind === "fitting"
                              ? (people.fittingSleepers[whose.fitting.id] ?? null)
                              : whose.sleeper.id
                    }
                    onClose={() => setWhose(null)}
                    onSaved={(next) => {
                        setPeople(next);
                        setWhose(null);
                    }}
                />
            )}
        </>
    );
}

function PersonPillowCard({
    customerId,
    title,
    pillow: initialPillow,
    canEdit,
    guideCustomer,
    guideFittings,
    guideFileTag,
    pillows,
    earlierDraftKeys,
    holder,
    sleepers,
    units,
    results,
    onPeople,
    onPillow,
    onWhose,
    catalog,
    onCatalog,
}: {
    customerId: string;
    title: string | null;
    pillow: CustomerPillowView;
    canEdit: boolean;
    guideCustomer: { first_name: string | null; last_name: string | null };
    guideFittings: FittingAnswersView[];
    guideFileTag: string | undefined;
    pillows: readonly CustomerPillowView[];
    earlierDraftKeys: string;
    holder: string;
    sleepers: Sleeper[];
    units: StaffUnit[];
    results: ReactNode;
    onPeople: (next: StaffPeople) => void;
    onPillow: (next: CustomerPillowView) => void;
    onWhose: (whose: Whose) => void;
    catalog: FillingItem[] | null;
    onCatalog: (items: FillingItem[]) => void;
}) {
    const pillow = initialPillow;
    const forCustomer = useMemo(() => customerFacingPillow(pillow), [pillow]);
    const [open, setOpen] = useState<"link" | "readjust" | null>(null);
    const [session, setSession] = useState(0);
    const openDialog = (kind: "link" | "readjust") => {
        setSession((n) => n + 1);
        setOpen(kind);
    };
    const canReadjust = canEdit && pillow.source !== "none";
    const draftKey = readjustDraftKey(customerId, pillow.sleeper?.id ?? null);
    const draftAt = useDraftSavedAt(canReadjust ? draftKey : null);
    const reopened = useRef(false);
    useEffect(() => {
        if (!canReadjust || reopened.current || !reopensDraft(draftKey, earlierDraftKeys.split("\n"), (k) => readDraft(k) !== null)) return;
        reopened.current = true;
        setSession((n) => n + 1);
        setOpen("readjust");
    }, [canReadjust, draftKey, earlierDraftKeys]);

    const canDownload = forCustomer !== null && pillowGuideOffered(pillow);
    const sleeper = pillow.sleeper;

    return (
        <Card data-person={sleeper?.id ?? HOLDER}>
            <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <CardTitle className="text-base flex min-w-0 items-center gap-2">
                        <BedDouble className="h-4 w-4 shrink-0" aria-hidden />
                        <span className="[overflow-wrap:anywhere]">{title ?? "Pillow"}</span>
                        {canEdit && sleeper && (
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 shrink-0"
                                aria-label={`Rename or remove ${sleeper.name}`}
                                onClick={() => onWhose({ kind: "name", sleeper })}
                            >
                                <Pencil className="h-3.5 w-3.5" aria-hidden />
                            </Button>
                        )}
                    </CardTitle>
                    {(canEdit || canDownload) && (
                        <div className="flex flex-wrap gap-2">
                            {canEdit && (
                                <Button variant="outline" size="sm" onClick={() => openDialog("link")}>
                                    <Link2 className="mr-1.5 h-4 w-4" aria-hidden />
                                    {pillow.source === "none" ? "Link pillow" : "Change pillow"}
                                </Button>
                            )}
                            {canEdit && pillow.source !== "none" && (
                                <Button variant="outline" size="sm" onClick={() => openDialog("readjust")}>
                                    <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden />
                                    Re-adjust
                                </Button>
                            )}
                            {forCustomer && canDownload && (
                                <PillowSheetButton pillow={forCustomer} customer={guideCustomer} fittings={guideFittings} fileTag={guideFileTag} />
                            )}
                        </div>
                    )}
                </div>
                <CardDescription>
                    <Source pillow={pillow} />
                    {pillow.source === "none" && canEdit ? " Link the size and Filling Template they have to draw it here." : ""}
                </CardDescription>
                <ProfileLine pillow={pillow} />
            </CardHeader>
            {(pillow.source !== "none" || units.length > 0 || results) && (
                <CardContent className="space-y-4">
                    {canReadjust && draftAt !== null && open !== "readjust" && (
                        <DraftNotice
                            kind="waiting"
                            what="re-adjustment"
                            savedAt={draftAt}
                            onRestore={() => openDialog("readjust")}
                            onDiscard={() => clearDraft(draftKey)}
                        />
                    )}
                    {pillow.source !== "none" && <Drawing pillow={pillow} />}
                    {units.length > 0 && (
                        <div className="space-y-2">
                            <p className="text-sm font-medium">Bought here</p>
                            <UnitList units={units} holder={holder} sleepers={sleepers} canEdit={canEdit} onWhose={onWhose} />
                        </div>
                    )}
                    {results}
                </CardContent>
            )}
            {canEdit && (
                <LinkDialog
                    key={`link-${session}`}
                    customerId={customerId}
                    pillow={pillow}
                    pillows={pillows}
                    holder={holder}
                    sleepers={sleepers}
                    open={open === "link"}
                    onOpenChange={(next) => setOpen(next ? "link" : null)}
                    onSaved={(next) => {
                        onPeople(next);
                        setOpen(null);
                    }}
                />
            )}
            {canEdit && pillow.source !== "none" && open === "readjust" && (
                <ReadjustDialog
                    key={`readjust-${session}`}
                    customerId={customerId}
                    draftKey={draftKey}
                    pillow={pillow}
                    personName={title}
                    open
                    onOpenChange={(next) => setOpen(next ? "readjust" : null)}
                    onSaved={(next) => {
                        onPillow(next);
                        setOpen(null);
                    }}
                    catalog={catalog}
                    onCatalog={onCatalog}
                />
            )}
        </Card>
    );
}

function UnitList({
    units,
    holder,
    sleepers,
    canEdit,
    onWhose,
}: {
    units: StaffUnit[];
    holder: string;
    sleepers: Sleeper[];
    canEdit: boolean;
    onWhose: (whose: Whose) => void;
}) {
    return (
        <ul className="divide-y rounded-md border">
            {units.map((u) => (
                <li key={`${u.orderItemId}#${u.unit}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-2 text-sm">
                    <div className="min-w-0 space-y-0.5">
                        <p className="[overflow-wrap:anywhere]">
                            <span className="font-medium">{u.name}</span>
                            {u.size ? ` · ${u.size}` : ""}
                            <span className="text-muted-foreground"> · {u.orderNumber ? `order ${u.orderNumber}` : formatAdminDateMY(u.paidAt)}</span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {u.forSomeoneUnnamed ? (
                                "For someone else, not named yet"
                            ) : (
                                <>
                                    For <span className="text-foreground">{personName(holder, sleepers, u.sleeperId)}</span>
                                    {u.removedByCustomer ? " · removed by the customer" : !u.answered ? " · not answered yet" : ""}
                                </>
                            )}
                        </p>
                    </div>
                    {canEdit && (
                        <Button variant="outline" size="sm" className="h-7" onClick={() => onWhose({ kind: "unit", unit: u })}>
                            Change
                        </Button>
                    )}
                </li>
            ))}
        </ul>
    );
}

function ResultsNote({ failed }: { failed: boolean }) {
    return failed ? (
        <p role="alert" className="text-sm text-destructive">
            This account&apos;s Results couldn&apos;t be loaded. Reload the page to try again.
        </p>
    ) : (
        <p className="text-xs text-muted-foreground">Showing the account&apos;s latest 50 Results. Results lists the rest.</p>
    );
}

function toPick(choice: string, newName: string): PersonPick {
    if (choice === SOMEONE_NEW) return { newName };
    return { sleeperId: choice === HOLDER ? null : choice };
}

function PersonField({
    id,
    holder,
    sleepers,
    nameOnForm,
    choice,
    onChoice,
    newName,
    onNewName,
}: {
    id: string;
    holder: string;
    sleepers: Sleeper[];
    nameOnForm?: string | null;
    choice: string;
    onChoice: (v: string) => void;
    newName: string;
    onNewName: (v: string) => void;
}) {
    const options = personOptions(holder, sleepers, nameOnForm ?? null);
    return (
        <div className="space-y-1.5">
            <Label htmlFor={id}>Name</Label>
            <Select value={choice} onValueChange={onChoice}>
                <SelectTrigger id={id} className="w-full">
                    <SelectValue placeholder="Choose who" />
                </SelectTrigger>
                <SelectContent className="max-h-80">
                    {options.map((o) => (
                        <SelectItem key={o.sleeperId ?? HOLDER} value={o.sleeperId ?? HOLDER} textValue={o.name}>
                            {o.name}
                            {o.sleeperId === null ? <span className="text-xs text-muted-foreground"> · account holder</span> : null}
                        </SelectItem>
                    ))}
                    <SelectItem value={SOMEONE_NEW} textValue="Someone new">
                        Someone new
                    </SelectItem>
                </SelectContent>
            </Select>
            {choice === SOMEONE_NEW && (
                <Input
                    aria-label="Name or nickname"
                    placeholder="Name or nickname"
                    maxLength={80}
                    value={newName}
                    onChange={(e) => onNewName(e.target.value)}
                    autoFocus
                />
            )}
        </div>
    );
}

async function sendPeople(
    url: string,
    method: "PUT" | "PATCH" | "DELETE",
    body?: unknown,
): Promise<{ ok: true; people: StaffPeople } | { ok: false; error: string }> {
    try {
        const res = await fetch(url, {
            method,
            headers: body === undefined ? undefined : { "Content-Type": "application/json" },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) return { ok: false, error: json?.error ?? "Could not save." };
        return { ok: true, people: json.people as StaffPeople };
    } catch {
        return { ok: false, error: "Could not save." };
    }
}

function WhoseDialog({
    customerId,
    whose,
    holder,
    sleepers,
    current,
    onClose,
    onSaved,
}: {
    customerId: string;
    whose: Whose;
    holder: string;
    sleepers: Sleeper[];
    current: string | null | undefined;
    onClose: () => void;
    onSaved: (next: StaffPeople) => void;
}) {
    const nameOnForm = whose.kind === "fitting" ? whose.fitting.nameOnForm : null;
    const [choice, setChoice] = useState<string>(current === undefined ? SOMEONE_NEW : (current ?? HOLDER));
    const [newName, setNewName] = useState(whose.kind === "name" ? whose.sleeper.name : "");
    const [saving, setSaving] = useState<"save" | "remove" | null>(null);
    const [error, setError] = useState<string | null>(null);
    const base = `/api/shop/customers/${customerId}/sleepers`;

    const run = async (kind: "save" | "remove") => {
        setSaving(kind);
        setError(null);
        const done =
            whose.kind === "name"
                ? kind === "remove"
                    ? await sendPeople(`${base}/${whose.sleeper.id}`, "DELETE")
                    : await sendPeople(`${base}/${whose.sleeper.id}`, "PATCH", { name: newName })
                : whose.kind === "unit"
                  ? await sendPeople(`${base}/units`, "PUT", {
                        orderItemId: whose.unit.orderItemId,
                        unit: whose.unit.unit,
                        person: toPick(choice, newName),
                    })
                  : await sendPeople(`${base}/fittings`, "PUT", { fittingId: whose.fitting.id, person: toPick(choice, newName) });
        setSaving(null);
        if (done.ok) onSaved(done.people);
        else setError(done.error);
    };

    const title =
        whose.kind === "name"
            ? `Rename ${whose.sleeper.name}`
            : whose.kind === "fitting"
              ? "Whose fitting is this?"
              : whose.unit.productType === "bolster"
                ? "Whose bolster is this?"
                : "Whose pillow is this?";
    const description =
        whose.kind === "name"
            ? "The name or nickname shows on their pillows, bolsters and fittings here and on the account holder's Profile. A name with nothing on record can be removed."
            : whose.kind === "fitting"
              ? `The fitting on ${formatAdminDateMY(whose.fitting.fittedAt)}${whose.fitting.nameOnForm ? `, under ${whose.fitting.nameOnForm} on the form` : ""}. It then draws that person's pillow, not the account holder's.`
              : `${whose.unit.name}${whose.unit.size ? ` · ${whose.unit.size}` : ""}${whose.unit.orderNumber ? `, order ${whose.unit.orderNumber}` : ""}. The customer sees this filled in on their account. It changes no order or stock.`;

    return (
        <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle className="[overflow-wrap:anywhere]">{title}</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                {whose.kind === "name" ? (
                    <div className="space-y-1.5">
                        <Label htmlFor="sleeper-name">Name</Label>
                        <Input
                            id="sleeper-name"
                            placeholder="Name or nickname"
                            maxLength={80}
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                        />
                    </div>
                ) : (
                    <PersonField
                        id="whose-name"
                        holder={holder}
                        sleepers={sleepers}
                        nameOnForm={nameOnForm}
                        choice={choice}
                        onChoice={setChoice}
                        newName={newName}
                        onNewName={setNewName}
                    />
                )}
                {error && <p className="text-sm text-destructive">{error}</p>}
                <DialogFooter className="gap-2 sm:justify-between">
                    {whose.kind === "name" ? (
                        <Button variant="ghost" onClick={() => void run("remove")} disabled={saving !== null}>
                            {saving === "remove" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                            Remove name
                        </Button>
                    ) : (
                        <span className="max-sm:hidden" />
                    )}
                    <div className="flex flex-col-reverse gap-2 sm:flex-row">
                        <Button variant="outline" onClick={onClose} disabled={saving !== null}>
                            Cancel
                        </Button>
                        <Button onClick={() => void run("save")} disabled={saving !== null || (choice === SOMEONE_NEW || whose.kind === "name" ? !newName.trim() : false)}>
                            {saving === "save" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                            Save
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function orderLabel(order: NonNullable<CustomerPillowView["order"]>) {
    return `${order.size ?? "Size not recorded"} · ${order.templateName ?? "custom mix"}`;
}

function boughtOn(order: NonNullable<CustomerPillowView["order"]>) {
    return `${formatAdminDateMY(order.paidAt)}${order.orderNumber ? `, order ${order.orderNumber}` : ""}`;
}

function Source({ pillow }: { pillow: CustomerPillowView }) {
    if (pillow.source === "linked" && pillow.link) {
        return (
            <>
                {pillow.link.readjusted ? "Re-adjusted" : "Linked"}
                {pillow.link.linkedBy ? ` by ${pillow.link.linkedBy}` : ""} on {formatAdminDateMY(pillow.link.linkedAt)}
                {pillow.link.readjusted ? `, from ${pillow.template?.name ?? "a custom mix"}` : ""}.
                {pillow.order
                    ? ` Bought here on ${boughtOn(pillow.order)}: ${orderLabel(pillow.order)}.`
                    : pillow.fitting
                      ? ` The fitting on ${formatAdminDateMY(pillow.fitting.fittedAt)} recorded ${pillow.fitting.label}.`
                      : ""}
            </>
        );
    }
    if (pillow.source === "order" && pillow.order) {
        return (
            <>
                Bought here on {boughtOn(pillow.order)}, drawn as it was built.
                {pillow.fitting ? ` The fitting on ${formatAdminDateMY(pillow.fitting.fittedAt)} recorded ${pillow.fitting.label}.` : ""}
            </>
        );
    }
    if (pillow.source === "fitting" && pillow.fitting) {
        return (
            <>
                From the fitting on {formatAdminDateMY(pillow.fitting.fittedAt)}: {pillow.fitting.label}. Drawn from the Filling
                Template of that type as it is now.
            </>
        );
    }
    if (pillow.fitting) {
        return (
            <>
                No pillow on record: the fitting on {formatAdminDateMY(pillow.fitting.fittedAt)} recorded no pillow size or
                configuration type, and none is linked.
            </>
        );
    }
    return <>No pillow on record: no fitting names one, and none is linked.</>;
}

function ProfileLine({ pillow }: { pillow: CustomerPillowView }) {
    if (pillow.placements.length === 0) return null;
    const shown = pillow.onProfile;
    const Icon = shown ? Eye : EyeOff;
    return (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <Icon className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
                {shown
                    ? "Their Profile shows it too."
                    : "Not on their Profile until they buy a pillow here, or one is linked."}
            </span>
        </p>
    );
}

function Drawing({ pillow }: { pillow: CustomerPillowView }) {
    const placements = useMemo(() => rowsToPillowPlacements(pillow.placements), [pillow.placements]);
    const notices = pillow.source === "fitting" ? matchNotices(pillow.match) : [];
    const readjusted = pillow.source === "linked" && pillow.link?.readjusted === true;
    if (pillow.source === "linked" && !readjusted && pillow.template && !pillow.templates.some((t) => t.id === pillow.template?.id)) {
        notices.push(`${pillow.template.name} is no longer active in Configure.`);
    }
    if (pillow.source === "linked" && pillow.link && pillow.order && Date.parse(pillow.order.paidAt) > Date.parse(pillow.link.linkedAt)) {
        notices.push(
            `They bought a pillow here on ${formatAdminDateMY(pillow.order.paidAt)}, after this ${readjusted ? "re-adjustment" : "link"}. Use the order's, under Change pillow, to draw it as it was built.`,
        );
    }
    const pieces = placements.length;
    if (pillow.source === "fitting" && pieces > 0 && !pillowGuideOffered(pillow)) {
        notices.push("Download PDF appears once you link the pillow they have: this drawing is the nearest template, so its fill order may not match theirs.");
    }
    const drawn = pillow.template !== null || pieces > 0;
    return (
        <>
            <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">Size {pillow.size ?? "not recorded"}</Badge>
                <span className="font-medium">
                    {pillow.template?.name ?? (pillow.source === "order" || readjusted ? "Custom mix" : "No Filling Template")}
                </span>
                {readjusted && <Badge variant="outline">Re-adjusted</Badge>}
                {drawn && (
                    <span className="text-xs text-muted-foreground">
                        {pieces} piece{pieces === 1 ? "" : "s"}
                        {!readjusted && pillow.template?.keys.length
                            ? ` · serves ${formatTemplateKeys("pillow", pillow.template.keys)}`
                            : ""}
                    </span>
                )}
            </div>
            {notices.length > 0 && (
                <ul className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                    {notices.map((n) => (
                        <li key={n} className="flex gap-2">
                            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                            <span>{n}</span>
                        </li>
                    ))}
                </ul>
            )}
            {drawn && (
                <>
                    <PillowXray
                        placements={placements}
                        items={pillow.items}
                        size={pillow.size}
                        colorOverrides={pillow.colorOverrides}
                        dimensionOverrides={pillow.dimensionOverrides}
                    />
                    {pieces > 0 ? (
                        <PillowContents label="Derived pack list" placements={placements} items={pillow.items} forStaff />
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            {pillow.template?.name ?? "This pillow"} has no placements laid out yet.
                        </p>
                    )}
                </>
            )}
        </>
    );
}

function templateOption(t: MatchableTemplate) {
    return (
        <SelectItem key={t.id} value={String(t.id)} textValue={t.name}>
            <span className="flex flex-wrap items-baseline gap-x-2">
                <span>{t.name}</span>
                {t.keys.length > 0 && (
                    <span className="text-xs text-muted-foreground">{formatTemplateKeys("pillow", t.keys)}</span>
                )}
            </span>
        </SelectItem>
    );
}

function choiceSleeperId(choice: string): string | null | undefined {
    if (choice === SOMEONE_NEW) return undefined;
    return choice === HOLDER ? null : choice;
}

function LinkDialog({
    customerId,
    pillow: opener,
    pillows,
    holder,
    sleepers,
    open,
    onOpenChange,
    onSaved,
}: {
    customerId: string;
    pillow: CustomerPillowView;
    pillows: readonly CustomerPillowView[];
    holder: string;
    sleepers: Sleeper[];
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: (next: StaffPeople) => void;
}) {
    const [choice, setChoice] = useState<string>(opener.sleeper?.id ?? HOLDER);
    const [newName, setNewName] = useState("");
    const view = linkDialogView(pillows, choiceSleeperId(choice));
    const [size, setSize] = useState<PillowSizeKey>(view.size);
    const [templateId, setTemplateId] = useState<string>(view.templateId === null ? NO_TEMPLATE : String(view.templateId));
    const [saving, setSaving] = useState<"link" | "unlink" | null>(null);
    const [error, setError] = useState<string | null>(null);

    const templates = opener.templates;
    const serving = templates.filter((t) => t.keys.includes(size));
    const others = templates.filter((t) => !t.keys.includes(size));
    const picked = templates.find((t) => String(t.id) === templateId) ?? null;

    const choose = (next: string) => {
        const nextView = linkDialogView(pillows, choiceSleeperId(next));
        setChoice(next);
        setSize(nextView.size);
        setTemplateId(nextView.templateId === null ? NO_TEMPLATE : String(nextView.templateId));
    };

    const close = (next: boolean) => {
        if (!saving) onOpenChange(next);
    };

    const send = async (kind: "link" | "unlink") => {
        setSaving(kind);
        setError(null);
        const url = `/api/shop/customers/${customerId}/pillow`;
        const target = view.pillow?.sleeper ?? null;
        const done =
            kind === "link"
                ? await sendPeople(url, "PUT", {
                      size,
                      fillingTemplateId: templateId === NO_TEMPLATE ? null : Number(templateId),
                      person: toPick(choice, newName),
                  })
                : await sendPeople(target ? `${url}?sleeper=${encodeURIComponent(target.id)}` : url, "DELETE");
        setSaving(null);
        if (done.ok) onSaved(done.people);
        else setError(done.error === "Could not save." ? "Could not save the pillow." : done.error);
    };

    return (
        <Dialog open={open} onOpenChange={close}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{view.title}</DialogTitle>
                    <DialogDescription>
                        The size and Filling Template this person has. It replaces what their order or fitting records on this
                        page{view.readjusted ? ", and the fillings their last re-adjustment left in it" : ""}, shows on the
                        account holder&apos;s Profile too, and changes no Result, order or stock.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <PersonField
                        id="pillow-person"
                        holder={holder}
                        sleepers={sleepers}
                        choice={choice}
                        onChoice={choose}
                        newName={newName}
                        onNewName={setNewName}
                    />
                    <div className="space-y-1.5">
                        <Label htmlFor="pillow-size">Size</Label>
                        <Select value={size} onValueChange={(v) => setSize(v as PillowSizeKey)}>
                            <SelectTrigger id="pillow-size" className="w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {PILLOW_TEMPLATE_KEYS.map((k) => (
                                    <SelectItem key={k} value={k}>
                                        {k}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="pillow-template">Filling Template</Label>
                        <Select value={templateId} onValueChange={setTemplateId}>
                            <SelectTrigger id="pillow-template" className="w-full">
                                <SelectValue placeholder="Choose a template" />
                            </SelectTrigger>
                            <SelectContent className="max-h-80">
                                <SelectItem value={NO_TEMPLATE} textValue="None, size only">
                                    None, size only
                                </SelectItem>
                                {serving.length > 0 && <SelectGroupLabel>Serves {size}</SelectGroupLabel>}
                                {serving.map(templateOption)}
                                {others.length > 0 && <SelectGroupLabel>Other sizes</SelectGroupLabel>}
                                {others.map(templateOption)}
                            </SelectContent>
                        </Select>
                        {picked && !picked.keys.includes(size) && (
                            <p className="text-xs text-muted-foreground">
                                {picked.name} serves {formatTemplateKeys("pillow", picked.keys)}: it will be drawn at {size}.
                            </p>
                        )}
                    </div>
                    {error && <p className="text-sm text-destructive">{error}</p>}
                </div>
                <DialogFooter className="gap-2 sm:justify-between">
                    {view.unlinkLabel ? (
                        <Button variant="ghost" onClick={() => void send("unlink")} disabled={saving !== null}>
                            {saving === "unlink" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                            {view.unlinkLabel}
                        </Button>
                    ) : (
                        <span className="max-sm:hidden" />
                    )}
                    <div className="flex flex-col-reverse gap-2 sm:flex-row">
                        <Button variant="outline" onClick={() => close(false)} disabled={saving !== null}>
                            Cancel
                        </Button>
                        <Button onClick={() => void send("link")} disabled={saving !== null || (choice === SOMEONE_NEW && !newName.trim())}>
                            {saving === "link" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                            Save pillow
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
