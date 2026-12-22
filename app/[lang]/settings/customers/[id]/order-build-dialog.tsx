"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Loader2, RotateCcw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { BolsterCompartmentList } from "@/components/spatial/bolster-compartment-list";
import { useBolsterFit, useCut, useItemMaps, usePillowFit } from "@/components/spatial/use-pillow-fit";
import { confirmSaveWithBolsterFit, confirmSaveWithOverCells } from "@/components/spatial/xray-fit-banner";
import { NeckFillingAnswers, NeckFillingReason } from "@/components/spatial/neck-filling-answers";
import { XrayPackList } from "@/components/spatial/xray-pack-list";
import { XraySectionDock } from "@/components/spatial/xray-section-dock";
import { useStaffOrderBuildOptions } from "@/hooks/use-staff-order-build-options";
import { unansweredNecks, unansweredNecksReason } from "@/lib/configurator/staff-assist";
import {
    asSuggestions,
    bolsterPlacementsToRows,
    pillowPlacementsToRows,
    placementsExactMatch,
    rowsToBolsterPlacements,
    rowsToPillowPlacements,
    type AnyPlacement,
    type BolsterPlacement,
    type BolsterPlacementRow,
    type PillowPlacement,
    type PillowPlacementRow,
    type Section,
} from "@/lib/spatial-fillings/core";
import { fillingLabel } from "@/lib/spatial-fillings/filling-groups";
import { softBodyFromPayload } from "@/lib/spatial-fillings/soft-body-settings";
import type { BolsterLength } from "@/lib/spatial-fillings/xray-layout";
import { fillingSourceLabel } from "@/lib/staff-orders/build-snapshot";
import type { BuildPartOption, StaffOrderBuildOptions } from "@/lib/staff-orders/builds";
import type { StaffOrderBuildPlacement } from "@/lib/staff-orders/shared";

import { TemplateSaveActions, type TemplateScope } from "./build-template-actions";

const XrayEditor = dynamic(() => import("@/components/spatial/xray-editor").then((m) => m.XrayEditor), {
    ssr: false,
    loading: () => <Skeleton className="aspect-[664/374] w-full rounded-lg" />,
});
const XrayBolsterEditor = dynamic(() => import("@/components/spatial/xray-editor").then((m) => m.XrayBolsterEditor), {
    ssr: false,
    loading: () => <Skeleton className="aspect-[664/374] w-full rounded-lg" />,
});
const XrayCrossSectionStrip = dynamic(
    () => import("@/components/spatial/xray-cross-section-strip").then((m) => m.XrayCrossSectionStrip),
    { ssr: false },
);

export type OrderBuild = {
    templateId: number | null;
    placements: StaffOrderBuildPlacement[];
    filling: string;
    pieces: number;
    coverItemId: number | null;
    caseItemId: number | null;
    cover: string | null;
    case: string | null;
    adds: number;
};

type Template = StaffOrderBuildOptions["templates"][number];

const NO_TEMPLATE = "none";

const money = (n: number) => new Intl.NumberFormat("en-SG", { style: "currency", currency: "SGD" }).format(n);
const signedMoney = (n: number) => `${n < 0 ? "−" : "+"}${money(Math.abs(n))}`;

export function OrderBuildDialog({
    open,
    onOpenChange,
    variantId,
    title,
    initial,
    onSave,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    variantId: string | null;
    title: string;
    initial: OrderBuild | null;
    onSave: (build: OrderBuild) => void;
}) {
    const { options, error } = useStaffOrderBuildOptions(open ? variantId : null);
    const saveLabel = initial ? "Save build" : "Add to order";

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="sm:max-w-6xl md:max-h-[92dvh] md:w-[calc(100%-2rem)] md:overflow-y-auto"
                onOpenAutoFocus={(e) => {
                    e.preventDefault();
                    (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
                }}
            >
                <DialogHeader>
                    <DialogTitle>Build for {title}</DialogTitle>
                    <DialogDescription>
                        Start from a Filling Template and change what this customer needs. Fillings do not change the
                        price. A different cover or case does where Costings prices it differently, and each Ear
                        Comfort Pad placed inside adds its own. Stock leaves when the order is paid.
                    </DialogDescription>
                </DialogHeader>

                {error ? (
                    <p className="text-sm text-destructive" role="alert">
                        {error}
                    </p>
                ) : !options ? (
                    <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        Loading the Filling Templates…
                    </div>
                ) : options.productType === "pillow" ? (
                    <PillowBuild
                        key={options.variantId}
                        options={options}
                        initial={initial}
                        saveLabel={saveLabel}
                        onCancel={() => onOpenChange(false)}
                        onSave={onSave}
                    />
                ) : (
                    <BolsterBuild
                        key={options.variantId}
                        options={options}
                        initial={initial}
                        saveLabel={saveLabel}
                        onCancel={() => onOpenChange(false)}
                        onSave={onSave}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}

type BuildProps = {
    options: StaffOrderBuildOptions;
    initial: OrderBuild | null;
    saveLabel: string;
    onCancel: () => void;
    onSave: (build: OrderBuild) => void;
};

function startingTemplate(options: StaffOrderBuildOptions, initial: OrderBuild | null): Template | null {
    const id = initial ? initial.templateId : options.defaultTemplateId;
    return options.templates.find((t) => t.id === id) ?? null;
}

function templateScope(options: StaffOrderBuildOptions): TemplateScope | null {
    const key = options.productType === "pillow" ? options.size : options.length;
    return key ? { kind: options.productType, key } : null;
}

function useBuildTemplate<P extends AnyPlacement>(
    options: StaffOrderBuildOptions,
    initial: OrderBuild | null,
    toPlacements: (rows: Template["placements"]) => P[],
    fromRecipe: (placements: P[]) => P[],
) {
    const [templates, setTemplates] = useState<Template[]>(options.templates);
    const [template, setTemplate] = useState<Template | null>(() => startingTemplate(options, initial));
    const [placements, setPlacements] = useState<P[]>(() =>
        initial
            ? toPlacements(initial.placements as Template["placements"])
            : fromRecipe(toPlacements(template?.placements ?? [])),
    );
    const templatePlacements = useMemo(() => (template ? fromRecipe(toPlacements(template.placements)) : []), [template, toPlacements, fromRecipe]);
    const matches = template !== null && placementsExactMatch(placements, templatePlacements);
    const choose = (value: string) => {
        const next = templates.find((t) => String(t.id) === value) ?? null;
        setTemplate(next);
        setPlacements(next ? fromRecipe(toPlacements(next.placements)) : []);
    };
    const adopt = (saved: Template) => {
        setTemplates((prev) =>
            [...prev.filter((t) => t.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)),
        );
        setTemplate(saved);
    };
    const filling = fillingSourceLabel({ matched: matches ? template : null, basedOn: template });
    return {
        templates,
        template,
        placements,
        setPlacements,
        matches,
        choose,
        adopt,
        filling,
        reset: () => setPlacements(templatePlacements),
    };
}

function TemplatePicker({
    options,
    templates,
    template,
    matches,
    pieces,
    onChoose,
    onReset,
    children,
}: {
    options: StaffOrderBuildOptions;
    templates: Template[];
    template: Template | null;
    matches: boolean;
    pieces: number;
    onChoose: (value: string) => void;
    onReset: () => void;
    children?: ReactNode;
}) {
    const scope =
        options.productType === "pillow" ? `Size ${options.size} · ${options.tier}` : `${options.length} length`;
    return (
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
            <div className="w-full space-y-1.5 sm:w-72">
                <Label htmlFor="order-build-template">Filling Template</Label>
                <Select value={template ? String(template.id) : ""} onValueChange={onChoose}>
                    <SelectTrigger id="order-build-template" className="w-full">
                        <SelectValue placeholder="Choose a template" />
                    </SelectTrigger>
                    <SelectContent>
                        {templates.map((t) => (
                            <SelectItem key={t.id} value={String(t.id)}>
                                {t.name}
                                {t.id === options.defaultTemplateId ? " (default)" : ""}
                            </SelectItem>
                        ))}
                        <SelectItem value={NO_TEMPLATE}>No template: start empty</SelectItem>
                    </SelectContent>
                </Select>
            </div>
            <div className="flex flex-wrap items-center gap-2 pb-1.5 text-sm">
                <Badge variant="secondary" className="capitalize">
                    {scope}
                </Badge>
                <span className="text-muted-foreground tabular-nums">
                    {pieces} piece{pieces === 1 ? "" : "s"}
                </span>
                {template && !matches ? (
                    <>
                        <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">
                            Adjusted
                        </Badge>
                        <Button type="button" size="sm" variant="ghost" onClick={onReset}>
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                            Back to {template.name}
                        </Button>
                    </>
                ) : null}
            </div>
            {children}
            {templates.length === 0 ? (
                <p className="w-full text-sm text-muted-foreground">
                    No Filling Template is laid out for this size yet. Place the fillings by hand, or add a template
                    under Inventory → Configure.
                </p>
            ) : null}
        </div>
    );
}

type PartRole = "cover" | "case";

function startingPart(list: BuildPartOption[], wanted: number | null | undefined, defaultId: number | null): number | null {
    if (wanted != null && list.some((o) => o.itemId === wanted)) return wanted;
    return defaultId;
}

function useBuildParts(options: StaffOrderBuildOptions, initial: OrderBuild | null) {
    const [ids, setIds] = useState<Record<PartRole, number | null>>(() => ({
        cover: startingPart(options.covers, initial?.coverItemId, options.defaultCoverId),
        case: startingPart(options.cases, initial?.caseItemId, options.defaultCaseId),
    }));
    const cover = options.covers.find((o) => o.itemId === ids.cover) ?? null;
    const chosenCase = options.cases.find((o) => o.itemId === ids.case) ?? null;
    return {
        ids,
        choose: (role: PartRole, value: string) => setIds((prev) => ({ ...prev, [role]: Number(value) })),
        priceDelta: (cover?.priceDelta ?? 0) + (chosenCase?.priceDelta ?? 0),
        saved: { coverItemId: ids.cover, caseItemId: ids.case, cover: cover?.name ?? null, case: chosenCase?.name ?? null },
    };
}

function partNote(option: BuildPartOption, isDefault: boolean): string {
    return [
        isDefault ? "standard" : null,
        option.priceDelta == null ? "no price in Costings" : option.priceDelta !== 0 ? signedMoney(option.priceDelta) : null,
        option.onHand <= 0 ? "out of stock" : `${option.onHand} in stock`,
    ]
        .filter(Boolean)
        .join(" · ");
}

function PartPickers({
    options,
    ids,
    onChoose,
}: {
    options: StaffOrderBuildOptions;
    ids: Record<PartRole, number | null>;
    onChoose: (role: PartRole, value: string) => void;
}) {
    const pickers = [
        { role: "cover" as const, label: "Cover", list: options.covers, defaultId: options.defaultCoverId },
        { role: "case" as const, label: "Case", list: options.cases, defaultId: options.defaultCaseId },
    ].filter((p) => p.list.length > 0);
    if (pickers.length === 0) return null;
    return (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
            {pickers.map(({ role, label, list, defaultId }) => (
                <div key={role} className="w-full space-y-1.5 sm:w-96">
                    <Label htmlFor={`order-build-${role}`}>{label}</Label>
                    <Select value={ids[role] == null ? "" : String(ids[role])} onValueChange={(value) => onChoose(role, value)}>
                        <SelectTrigger id={`order-build-${role}`} className="w-full">
                            <SelectValue placeholder={`Choose a ${role}`} />
                        </SelectTrigger>
                        <SelectContent>
                            {list.map((o) => (
                                <SelectItem
                                    key={o.itemId}
                                    value={String(o.itemId)}
                                    disabled={o.itemId !== ids[role] && (o.priceDelta == null || o.onHand <= 0)}
                                >
                                    {o.name}
                                    <span className="text-muted-foreground"> · {partNote(o, o.itemId === defaultId)}</span>
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            ))}
        </div>
    );
}

function partsPriceNote(delta: number): string {
    return delta === 0 ? "" : ` · cover and case ${signedMoney(delta)}`;
}

function BuildFooter({
    children,
    saveLabel,
    disabled,
    reason = null,
    onCancel,
    onSave,
}: {
    children?: ReactNode;
    reason?: string | null;
    saveLabel: string;
    disabled: boolean;
    onCancel: () => void;
    onSave: () => void;
}) {
    return (
        <div className="md:sticky md:-bottom-6 md:z-10 md:-mx-6 md:-mb-6 md:border-t md:bg-background md:px-6 md:py-4">
            <NeckFillingReason reason={reason} className="pb-2" />
            <DialogFooter className="items-center gap-2 sm:justify-between">
                <p className="text-sm text-muted-foreground">{children}</p>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                    <Button type="button" variant="outline" onClick={onCancel}>
                        Cancel
                    </Button>
                    <Button type="button" onClick={onSave} disabled={disabled || reason !== null}>
                        {saveLabel}
                    </Button>
                </div>
            </DialogFooter>
        </div>
    );
}

const toPillow = (rows: Template["placements"]) => rowsToPillowPlacements(rows as PillowPlacementRow[]);
const asIs = <P,>(placements: P[]) => placements;
const toBolster = (rows: Template["placements"]) => rowsToBolsterPlacements(rows as BolsterPlacementRow[]);

function PillowBuild({ options, initial, saveLabel, onCancel, onSave }: BuildProps) {
    const build = useBuildTemplate<PillowPlacement>(options, initial, toPillow, asSuggestions);
    const parts = useBuildParts(options, initial);
    const { placements, setPlacements } = build;
    const { items, colorOverrides, dimensionOverrides } = options;

    const fit = usePillowFit(placements, options.size, items, dimensionOverrides);
    const { itemSubtypes, itemSizes, itemDims } = useItemMaps(items, dimensionOverrides);
    const softBody = useMemo(() => softBodyFromPayload(dimensionOverrides), [dimensionOverrides]);
    const { setCut, onDiveChange } = useCut();
    const [divedSection, setDivedSection] = useState<Section | null>(null);
    const [controlsSlot, setControlsSlot] = useState<HTMLElement | null>(null);
    const onXrayDive = useCallback(
        (section: Section | null) => {
            onDiveChange(section);
            setDivedSection(section);
        },
        [onDiveChange],
    );
    const pieces = placements.length;
    const extras = useMemo(() => {
        const priceOf = new Map(items.flatMap((i) => (i.msrp == null ? [] : [[i.id, i.msrp] as const])));
        const charged = placements.filter((p) => priceOf.has(p.itemId));
        return { count: charged.length, amount: charged.reduce((sum, p) => sum + (priceOf.get(p.itemId) ?? 0), 0) };
    }, [items, placements]);

    const rows = useMemo(() => pillowPlacementsToRows(placements), [placements]);
    const neckReason = useMemo(() => unansweredNecksReason(unansweredNecks(placements, items)), [placements, items]);

    const save = () => {
        if (!confirmSaveWithOverCells(fit, saveLabel)) return;
        onSave({
            templateId: build.template?.id ?? null,
            placements: rows,
            filling: build.filling,
            pieces,
            ...parts.saved,
            adds: parts.priceDelta + extras.amount,
        });
    };

    return (
        <div className="flex min-w-0 flex-col gap-4">
            <TemplatePicker
                options={options}
                templates={build.templates}
                template={build.template}
                matches={build.matches}
                pieces={pieces}
                onChoose={build.choose}
                onReset={build.reset}
            >
                <TemplateSaveActions
                    scope={templateScope(options)}
                    template={build.template}
                    matches={build.matches}
                    rows={rows}
                    confirmFit={(action) => confirmSaveWithOverCells(fit, action)}
                    onSaved={(saved) => build.adopt({ ...saved, placements: rows })}
                />
            </TemplatePicker>
            <PartPickers options={options} ids={parts.ids} onChoose={parts.choose} />
            <NeckFillingAnswers placements={placements} onPlacementsChange={setPlacements} items={items} />
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <div className="mx-auto w-full min-w-0 max-w-[52rem]">
                    <XrayEditor
                        placements={placements}
                        onPlacementsChange={setPlacements}
                        items={items}
                        pillowSize={options.size}
                        colorOverrides={colorOverrides}
                        dimensionOverrides={dimensionOverrides}
                        fit={fit}
                        onDiveChange={onXrayDive}
                        controlsSlot={controlsSlot}
                    />
                </div>
                <div className="relative max-md:hidden">
                    <XraySectionDock
                        dived={divedSection}
                        onSlot={setControlsSlot}
                        className="flex max-h-[26rem] bg-background lg:absolute lg:inset-x-0 lg:top-0 lg:max-h-full"
                    />
                </div>
            </div>
            <XrayCrossSectionStrip
                fit={fit}
                active={divedSection}
                onActiveChange={setCut}
                itemSubtypes={itemSubtypes}
                itemSizes={itemSizes}
                itemDims={itemDims}
                placements={placements}
                onPlacementsChange={setPlacements}
                items={items}
                colorOverrides={colorOverrides}
                softBody={softBody}
            />
            <section className="rounded-md border" aria-label="What goes in">
                <h3 className="flex items-center justify-between gap-2 border-b px-3 py-2 text-sm font-medium">
                    What goes in
                    <span className="text-xs font-normal text-muted-foreground tabular-nums">
                        {pieces} piece{pieces === 1 ? "" : "s"}
                    </span>
                </h3>
                {pieces === 0 ? (
                    <p className="px-3 py-3 text-sm text-muted-foreground">
                        Nothing yet. Choose a template, or click a section on the x-ray to add a filling.
                    </p>
                ) : (
                    <XrayPackList placements={placements} onPlacementsChange={setPlacements} items={items} />
                )}
            </section>
            <BuildFooter saveLabel={saveLabel} disabled={pieces === 0} reason={neckReason} onCancel={onCancel} onSave={save}>
                {build.filling}
                {extras.count > 0
                    ? ` · ${extras.count} Ear Comfort Pad${extras.count === 1 ? "" : "s"} add${extras.count === 1 ? "s" : ""} ${money(extras.amount)}`
                    : ""}
                {partsPriceNote(parts.priceDelta)}
            </BuildFooter>
        </div>
    );
}

function BolsterBuild({ options, initial, saveLabel, onCancel, onSave }: BuildProps) {
    const build = useBuildTemplate<BolsterPlacement>(options, initial, toBolster, asIs);
    const parts = useBuildParts(options, initial);
    const { placements, setPlacements } = build;
    const { items, colorOverrides, dimensionOverrides } = options;
    const length = (options.length ?? "medium") as BolsterLength;
    const fit = useBolsterFit(placements, length, items, dimensionOverrides);
    const listItems = useMemo(() => items.map((i) => ({ ...i, label: fillingLabel(i) })), [items]);
    const pieces = placements.length;

    const rows = useMemo(() => bolsterPlacementsToRows(placements), [placements]);

    const save = () => {
        if (!confirmSaveWithBolsterFit(fit, saveLabel)) return;
        onSave({
            templateId: build.template?.id ?? null,
            placements: rows,
            filling: build.filling,
            pieces,
            ...parts.saved,
            adds: parts.priceDelta,
        });
    };

    return (
        <div className="flex min-w-0 flex-col gap-4">
            <TemplatePicker
                options={options}
                templates={build.templates}
                template={build.template}
                matches={build.matches}
                pieces={pieces}
                onChoose={build.choose}
                onReset={build.reset}
            >
                <TemplateSaveActions
                    scope={templateScope(options)}
                    template={build.template}
                    matches={build.matches}
                    rows={rows}
                    confirmFit={(action) => confirmSaveWithBolsterFit(fit, action)}
                    onSaved={(saved) => build.adopt({ ...saved, placements: rows })}
                />
            </TemplatePicker>
            <PartPickers options={options} ids={parts.ids} onChoose={parts.choose} />
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <div className="mx-auto w-full min-w-0 max-w-[52rem]">
                    <XrayBolsterEditor
                        placements={placements}
                        length={length}
                        items={items}
                        colorOverrides={colorOverrides}
                        dimensionOverrides={dimensionOverrides}
                        fit={fit}
                    />
                </div>
                <section className="space-y-2" aria-label="What goes in">
                    <h3 className="text-sm font-medium">What goes in, in order</h3>
                    <BolsterCompartmentList value={placements} onChange={setPlacements} items={listItems} />
                </section>
            </div>
            <BuildFooter saveLabel={saveLabel} disabled={pieces === 0} onCancel={onCancel} onSave={save}>
                {build.filling}
                {partsPriceNote(parts.priceDelta)}
            </BuildFooter>
        </div>
    );
}
