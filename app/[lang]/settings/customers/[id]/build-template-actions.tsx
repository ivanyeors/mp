"use client";

import { usePathname } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CopyPlus, Loader2, Save } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import { formatTemplateKeys, type FillingKind } from "@/lib/filling-templates/keys";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import type { BolsterPlacementRow, PillowPlacementRow } from "@/lib/spatial-fillings/core";

export type TemplateScope = { kind: FillingKind; key: string };
export type SavedTemplate = { id: number; name: string };
type PlacementRows = Array<PillowPlacementRow | BolsterPlacementRow>;
type Failure = { ok: false; error: string };
type Answer = { template?: { id?: unknown; name?: unknown }; keys?: unknown; error?: unknown } | null;

const TEMPLATES = "/settings/inventory/configure/templates";
const NAME_MAX = 120;

export function templateSaveOffers(state: {
    canEdit: boolean;
    scope: TemplateScope | null;
    template: SavedTemplate | null;
    matches: boolean;
    pieces: number;
}): { saveNew: boolean; override: boolean } {
    const saveNew = state.canEdit && state.scope !== null && state.pieces > 0;
    return { saveNew, override: saveNew && state.template !== null && !state.matches };
}

async function send(url: string, method: string, body?: unknown): Promise<{ ok: true; json: Answer } | Failure> {
    try {
        const res = await fetch(url, {
            method,
            cache: "no-store",
            ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
        });
        const json = (await res.json().catch(() => null)) as Answer;
        if (res.ok) return { ok: true, json };
        if (res.status === 401 || res.status === 403) {
            return { ok: false, error: 'Changing Filling Templates needs the "Configure: make changes" permission.' };
        }
        return { ok: false, error: typeof json?.error === "string" ? json.error : "Could not save the Filling Template." };
    } catch {
        return { ok: false, error: "Could not reach the server. Check the connection and try again." };
    }
}

export async function saveAsNewTemplate(
    locale: Locale,
    scope: TemplateScope,
    name: string,
    rows: PlacementRows,
): Promise<{ ok: true; template: SavedTemplate } | Failure> {
    const base = withLocale(TEMPLATES, locale);
    const created = await send(base, "POST", {
        kind: scope.kind,
        key: scope.key,
        keys: [scope.key],
        name,
        role: "filling",
        is_active: true,
        lines: [],
        createOnly: true,
    });
    if (!created.ok) return created;
    const id = Number(created.json?.template?.id);
    if (!Number.isInteger(id) || id <= 0) return { ok: false, error: "Could not save the Filling Template." };
    const placed = await send(`${base}/${id}`, "PUT", { placements: rows });
    if (!placed.ok) {
        await send(base, "DELETE", { templateId: id });
        return placed;
    }
    const savedName = created.json?.template?.name;
    return { ok: true, template: { id, name: typeof savedName === "string" ? savedName : name } };
}

export async function overrideTemplate(locale: Locale, templateId: number, rows: PlacementRows): Promise<{ ok: true } | Failure> {
    const res = await send(`${withLocale(TEMPLATES, locale)}/${templateId}`, "PUT", { placements: rows });
    return res.ok ? { ok: true } : res;
}

async function templateSizes(locale: Locale, templateId: number): Promise<{ ok: true; keys: string[] } | Failure> {
    const res = await send(`${withLocale(TEMPLATES, locale)}/${templateId}`, "GET");
    if (!res.ok) return res;
    const keys = Array.isArray(res.json?.keys) ? res.json.keys.filter((k): k is string => typeof k === "string") : [];
    return { ok: true, keys };
}

async function canConfigure(): Promise<boolean> {
    const res = await fetch("/api/admin/context", { cache: "no-store" });
    const json = (await res.json().catch(() => null)) as { permissions?: unknown } | null;
    return Array.isArray(json?.permissions) && json.permissions.includes("configure-edit");
}

function sizesLabel(kind: FillingKind, keys: readonly string[]): string {
    const list = formatTemplateKeys(kind, keys);
    if (kind === "pillow") return `Size ${list}`;
    return `the ${list} length${keys.length === 1 ? "" : "s"}`;
}

type Step = { at: "idle" } | { at: "name" } | { at: "confirm"; sizes: string[] };

export function TemplateSaveActions({
    scope,
    template,
    matches,
    rows,
    confirmFit,
    onSaved,
}: {
    scope: TemplateScope | null;
    template: SavedTemplate | null;
    matches: boolean;
    rows: PlacementRows;
    confirmFit: (action: string) => boolean;
    onSaved: (saved: SavedTemplate) => void;
}) {
    const locale = getLocaleFromPathname(usePathname() ?? "") ?? DEFAULT_LOCALE;
    const access = useKeyedLoad("admin-context", canConfigure);
    const [step, setStep] = useState<Step>({ at: "idle" });
    const [name, setName] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const offers = templateSaveOffers({ canEdit: access.data === true, scope, template, matches, pieces: rows.length });
    if (!offers.saveNew || !scope) return null;
    const confirming = step.at === "confirm" && offers.override && template ? { template, sizes: step.sizes } : null;

    const close = () => {
        setStep({ at: "idle" });
        setError(null);
    };

    const saveNew = async (e: FormEvent) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) {
            setError("Give the new Filling Template a name.");
            return;
        }
        if (!confirmFit("Save it as a template")) return;
        setBusy(true);
        setError(null);
        const saved = await saveAsNewTemplate(locale, scope, trimmed, rows);
        setBusy(false);
        if (!saved.ok) {
            setError(saved.error);
            return;
        }
        close();
        setName("");
        onSaved(saved.template);
        toast.success(`Saved as ${saved.template.name} for ${sizesLabel(scope.kind, [scope.key])}. This build now uses it.`);
    };

    const askOverride = async () => {
        if (!template) return;
        setBusy(true);
        setError(null);
        const sizes = await templateSizes(locale, template.id);
        setBusy(false);
        if (!sizes.ok) {
            setError(sizes.error);
            return;
        }
        setStep({ at: "confirm", sizes: sizes.keys.length ? sizes.keys : [scope.key] });
    };

    const override = async () => {
        if (!confirming) return;
        if (!confirmFit(`Override ${confirming.template.name}`)) return;
        setBusy(true);
        setError(null);
        const saved = await overrideTemplate(locale, confirming.template.id, rows);
        setBusy(false);
        if (!saved.ok) {
            setError(saved.error);
            return;
        }
        close();
        onSaved(confirming.template);
        toast.success(`${confirming.template.name} now has these fillings.`);
    };

    return (
        <>
            <div className="flex flex-wrap items-center gap-2 pb-1.5">
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    aria-expanded={step.at === "name"}
                    onClick={() => {
                        setError(null);
                        setStep(step.at === "name" ? { at: "idle" } : { at: "name" });
                    }}
                >
                    <CopyPlus className="h-3.5 w-3.5" aria-hidden />
                    Save as new template
                </Button>
                {offers.override && template ? (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        aria-expanded={confirming !== null}
                        onClick={askOverride}
                    >
                        {busy && step.at === "idle" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                        ) : (
                            <Save className="h-3.5 w-3.5" aria-hidden />
                        )}
                        Override {template.name}
                    </Button>
                ) : null}
            </div>
            {step.at === "name" ? (
                <form
                    onSubmit={saveNew}
                    className="w-full space-y-2 rounded-md border p-3"
                    aria-label="Save as new Filling Template"
                >
                    <Label htmlFor="order-build-new-template">Name for the new Filling Template</Label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                            id="order-build-new-template"
                            value={name}
                            maxLength={NAME_MAX}
                            autoFocus
                            placeholder="e.g. Firm sides, soft centre"
                            onChange={(e) => setName(e.target.value)}
                            className="sm:w-80"
                        />
                        <div className="flex gap-2">
                            <Button type="submit" size="sm" disabled={busy}>
                                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
                                Save template
                            </Button>
                            <Button type="button" size="sm" variant="ghost" onClick={close}>
                                Cancel
                            </Button>
                        </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        Saved with the fillings above, for {sizesLabel(scope.kind, [scope.key])} only. To use it for
                        other {scope.kind === "pillow" ? "sizes" : "lengths"}, open it under Inventory → Configure.
                    </p>
                </form>
            ) : null}
            {confirming ? (
                <div
                    role="group"
                    aria-label={`Override ${confirming.template.name}`}
                    className="w-full space-y-2 rounded-md border border-amber-500/60 bg-amber-50 p-3 text-sm dark:bg-amber-950/30"
                >
                    <p className="font-medium">Override {confirming.template.name} with these fillings?</p>
                    <p>
                        This changes the Filling Template itself, not only this order. {confirming.template.name} is
                        used for {sizesLabel(scope.kind, confirming.sizes)}, and every product there that starts from
                        it will get these fillings from now on. Orders, Results and lines already added keep the
                        fillings they have.
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={override}>
                            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
                            Yes, override {confirming.template.name}
                        </Button>
                        <Button type="button" size="sm" variant="ghost" onClick={close}>
                            Cancel
                        </Button>
                    </div>
                </div>
            ) : null}
            {error ? (
                <p className="w-full text-sm text-destructive" role="alert">
                    {error}
                </p>
            ) : null}
        </>
    );
}
