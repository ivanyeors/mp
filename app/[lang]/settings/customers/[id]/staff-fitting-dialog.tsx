"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
    AGE_GROUP_OPTIONS,
    BED_FIRMNESS_OPTIONS,
    BLOOD_PRESSURE_OPTIONS,
    GENDER_OPTIONS,
    SLEEP_POSITION_OPTIONS,
    type SingleSelectOption,
} from "@/lib/configurator/answer-options";
import { PAIN_AREA_OPTIONS, togglePainArea } from "@/lib/configurator/pain-areas";
import {
    MEASUREMENT_FIELDS,
    STAFF_FITTING_PHOTO_LABELS,
    STAFF_FITTING_PHOTO_VIEWS,
    emptyStaffFittingInput,
    staffFittingInputFrom,
    todayInSingapore,
    type StaffFittingInput,
    type StaffFittingPhotoView,
} from "@/lib/fitting-import/staff-fitting";
import { fittingPhotoSrc, type FittingRecordView } from "@/lib/fitting-import/view";
import { shrinkPhoto } from "@/lib/images/shrink-photo";
import { cn } from "@/lib/utils";

const NOT_ANSWERED = "not-answered";
const YES_NO: SingleSelectOption[] = [
    { value: "yes", label: "Yes" },
    { value: "no", label: "No" },
];

type PhotoChange = { kind: "kept" } | { kind: "new"; dataUrl: string } | { kind: "removed" };

async function errorOf(res: Response, fallback: string): Promise<string | null> {
    if (res.ok) return null;
    const json = await res.json().catch(() => null);
    return typeof json?.error === "string" ? json.error : fallback;
}

export function StaffFittingDialog({
    customerId,
    fitting,
    open,
    onOpenChange,
}: {
    customerId: string;
    fitting: FittingRecordView | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const router = useRouter();
    const [answers, setAnswers] = useState<StaffFittingInput>(() =>
        fitting ? staffFittingInputFrom(fitting) : emptyStaffFittingInput(),
    );
    const [photos, setPhotos] = useState<Record<StaffFittingPhotoView, PhotoChange>>({
        front: { kind: "kept" },
        side: { kind: "kept" },
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const set = <K extends keyof StaffFittingInput>(key: K, value: StaffFittingInput[K]) =>
        setAnswers((a) => ({ ...a, [key]: value }));

    const close = (next: boolean) => {
        if (!saving) onOpenChange(next);
    };

    const save = async () => {
        setSaving(true);
        setError(null);
        try {
            const base = `/api/settings/customers/${customerId}/fittings`;
            const res = await fetch(fitting ? `${base}/${fitting.id}` : base, {
                method: fitting ? "PUT" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(answers),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.ok) {
                setError(json?.error ?? "Could not save the fitting.");
                return;
            }
            const fittingId = String(json.fittingId);
            const failed: string[] = [];
            for (const view of STAFF_FITTING_PHOTO_VIEWS) {
                const change = photos[view];
                if (change.kind === "kept") continue;
                const photoRes = await fetch(`${base}/${fittingId}/photos/${view}`, {
                    method: change.kind === "new" ? "PUT" : "DELETE",
                    headers: change.kind === "new" ? { "Content-Type": "application/json" } : undefined,
                    body: change.kind === "new" ? JSON.stringify({ dataUrl: change.dataUrl }) : undefined,
                });
                const problem = await errorOf(photoRes, "could not be saved");
                if (problem) failed.push(`${STAFF_FITTING_PHOTO_LABELS[view]}: ${problem}`);
            }
            router.refresh();
            if (failed.length) {
                setError(`The fitting is saved, but a photo is not. ${failed.join(" ")}`);
                return;
            }
            onOpenChange(false);
        } catch {
            setError("Could not save the fitting.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={close}>
            <DialogContent className="sm:max-w-2xl md:max-h-[90dvh] md:overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{fitting ? "Edit fitting" : "Add a fitting"}</DialogTitle>
                    <DialogDescription>
                        The customisation questions, filled in for this customer. Leave blank what you do not have. The
                        customer sees the answers on their Profile, not the photos. It changes no Result, order or stock.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-5">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="fitting-date">Date of the fitting</Label>
                            <DatePicker
                                id="fitting-date"
                                max={todayInSingapore()}
                                value={answers.fittedOn}
                                onChange={(v) => set("fittedOn", v)}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="fitting-unit">Measurements in</Label>
                            <Select value={answers.unit} onValueChange={(v) => set("unit", v as StaffFittingInput["unit"])}>
                                <SelectTrigger id="fitting-unit" className="w-full">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="in">Inches</SelectItem>
                                    <SelectItem value="cm">Centimetres</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <fieldset className="space-y-2">
                        <legend className="text-sm font-medium">Measurements</legend>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            {MEASUREMENT_FIELDS.map((m) => (
                                <div key={m.key} className="space-y-1.5">
                                    <Label htmlFor={`fitting-${m.key}`} className="text-xs text-muted-foreground">
                                        {m.letter}) {m.label}
                                    </Label>
                                    <Input
                                        id={`fitting-${m.key}`}
                                        inputMode="decimal"
                                        placeholder={answers.unit}
                                        value={answers[m.key]}
                                        onChange={(e) => set(m.key, e.target.value)}
                                    />
                                </div>
                            ))}
                        </div>
                    </fieldset>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <Choice id="fitting-gender" label="Gender" options={GENDER_OPTIONS} value={answers.gender} onChange={(v) => set("gender", v)} />
                        <Choice id="fitting-age" label="Age group" options={AGE_GROUP_OPTIONS} value={answers.ageGroup} onChange={(v) => set("ageGroup", v)} />
                        <Choice
                            id="fitting-bp"
                            label="Blood pressure"
                            options={BLOOD_PRESSURE_OPTIONS}
                            value={answers.bloodPressureLevel}
                            onChange={(v) => set("bloodPressureLevel", v)}
                        />
                        <Choice
                            id="fitting-bed"
                            label="Bed firmness"
                            options={BED_FIRMNESS_OPTIONS}
                            value={answers.bedFirmness}
                            onChange={(v) => set("bedFirmness", v)}
                        />
                        <Choice
                            id="fitting-ear"
                            label="Ear discomfort on side sleep"
                            options={YES_NO}
                            value={answers.earDiscomfortSideSleep}
                            onChange={(v) => set("earDiscomfortSideSleep", v as StaffFittingInput["earDiscomfortSideSleep"])}
                        />
                        <Choice
                            id="fitting-reflux"
                            label="Acid reflux"
                            options={YES_NO}
                            value={answers.acidReflux}
                            onChange={(v) => set("acidReflux", v as StaffFittingInput["acidReflux"])}
                        />
                        <Choice
                            id="fitting-bolster"
                            label="Uses bolsters"
                            options={YES_NO}
                            value={answers.usesBolster}
                            onChange={(v) => set("usesBolster", v as StaffFittingInput["usesBolster"])}
                        />
                    </div>

                    <Chips
                        legend="During or after sleep"
                        options={PAIN_AREA_OPTIONS}
                        selected={answers.sleepPainAreas}
                        onToggle={(v) => set("sleepPainAreas", togglePainArea(answers.sleepPainAreas, v))}
                    />
                    <Chips
                        legend="Sleeper"
                        options={SLEEP_POSITION_OPTIONS}
                        selected={answers.sleepPositionType}
                        onToggle={(v) =>
                            set(
                                "sleepPositionType",
                                answers.sleepPositionType.includes(v)
                                    ? answers.sleepPositionType.filter((x) => x !== v)
                                    : [...answers.sleepPositionType, v],
                            )
                        }
                    />

                    <fieldset className="space-y-2">
                        <legend className="text-sm font-medium">Photos</legend>
                        <div className="grid gap-3 sm:grid-cols-2">
                            {STAFF_FITTING_PHOTO_VIEWS.map((view) => (
                                <PhotoField
                                    key={view}
                                    view={view}
                                    savedSrc={
                                        fitting?.photos.includes(view) ? fittingPhotoSrc(customerId, fitting.id, view) : null
                                    }
                                    change={photos[view]}
                                    onChange={(change) => setPhotos((p) => ({ ...p, [view]: change }))}
                                    onProblem={setError}
                                />
                            ))}
                        </div>
                    </fieldset>

                    <div className="space-y-1.5">
                        <Label htmlFor="fitting-notes">Notes</Label>
                        <Textarea
                            id="fitting-notes"
                            rows={3}
                            maxLength={5000}
                            value={answers.notes}
                            onChange={(e) => set("notes", e.target.value)}
                        />
                    </div>
                    {error && (
                        <p role="alert" className="text-sm text-destructive">
                            {error}
                        </p>
                    )}
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => close(false)} disabled={saving}>
                        Cancel
                    </Button>
                    <Button onClick={() => void save()} disabled={saving}>
                        {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                        Save fitting
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function Choice({
    id,
    label,
    options,
    value,
    onChange,
}: {
    id: string;
    label: string;
    options: readonly SingleSelectOption[];
    value: string;
    onChange: (value: string) => void;
}) {
    return (
        <div className="space-y-1.5">
            <Label htmlFor={id}>{label}</Label>
            <Select value={value === "" ? NOT_ANSWERED : value} onValueChange={(v) => onChange(v === NOT_ANSWERED ? "" : v)}>
                <SelectTrigger id={id} className="w-full">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value={NOT_ANSWERED}>Not answered</SelectItem>
                    {options.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                            {o.label}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}

function Chips({
    legend,
    options,
    selected,
    onToggle,
}: {
    legend: string;
    options: readonly SingleSelectOption[];
    selected: readonly string[];
    onToggle: (value: string) => void;
}) {
    return (
        <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{legend}</legend>
            <div className="flex flex-wrap gap-2">
                {options.map((o) => {
                    const on = selected.includes(o.value);
                    return (
                        <button
                            key={o.value}
                            type="button"
                            aria-pressed={on}
                            onClick={() => onToggle(o.value)}
                            className={cn(
                                "rounded-full border px-3 py-1.5 text-sm transition-colors max-md:min-h-11",
                                on ? "border-primary bg-primary/10 font-medium" : "border-border hover:border-primary/50",
                            )}
                        >
                            {o.label}
                        </button>
                    );
                })}
            </div>
        </fieldset>
    );
}

function PhotoField({
    view,
    savedSrc,
    change,
    onChange,
    onProblem,
}: {
    view: StaffFittingPhotoView;
    savedSrc: string | null;
    change: PhotoChange;
    onChange: (change: PhotoChange) => void;
    onProblem: (message: string | null) => void;
}) {
    const input = useRef<HTMLInputElement>(null);
    const [reading, setReading] = useState(false);
    const label = STAFF_FITTING_PHOTO_LABELS[view];
    const shown = change.kind === "new" ? change.dataUrl : change.kind === "kept" ? savedSrc : null;

    const pick = async (file: File) => {
        setReading(true);
        onProblem(null);
        try {
            onChange({ kind: "new", dataUrl: await shrinkPhoto(file) });
        } catch {
            onProblem(`We couldn't read the ${label.toLowerCase()} photo. Please use a JPEG or PNG photo.`);
        } finally {
            setReading(false);
        }
    };

    return (
        <div className="space-y-2 rounded-lg border p-3">
            <p className="text-sm font-medium">{label}</p>
            <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-md border bg-muted">
                {shown ? (
                    <Image src={shown} alt={label} fill unoptimized sizes="320px" className="object-contain" />
                ) : (
                    <span className="text-xs text-muted-foreground">No photo</span>
                )}
            </div>
            <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={reading}>
                    {reading ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Camera className="mr-1.5 h-4 w-4" aria-hidden />}
                    {shown ? "Replace" : "Upload"}
                </Button>
                {shown && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onChange(savedSrc ? { kind: "removed" } : { kind: "kept" })}
                    >
                        <Trash2 className="mr-1.5 h-4 w-4" aria-hidden />
                        Remove
                    </Button>
                )}
            </div>
            <input
                ref={input}
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label={`${label} photo`}
                onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void pick(file);
                }}
            />
        </div>
    );
}
