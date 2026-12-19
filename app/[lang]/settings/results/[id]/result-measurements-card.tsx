"use client";

import { useId, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageActions, pageActionClassName, pageActionWideClassName } from "@/components/ui/page-actions";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMeasurementUnit } from "@/hooks/use-measurement-unit";
import { cn } from "@/lib/utils";
import {
  displayMeasurement,
  MEASUREMENT_UNITS,
  storedMeasurement,
  type MeasurementUnit,
} from "@/lib/results/measurement-units";
import type { MeasurementData, YesNoEmpty } from "./result-detail-client";
import { hasMeasurements } from "@/lib/results/draft-progress";

export type LengthKey = "shoulderLength" | "neckToBack" | "headToBack" | "neckLength";

type TypedInUnit = { text: string; cm: string; unit: MeasurementUnit; originalCm: string };

function liveTyped(entry: TypedInUnit | undefined, unit: MeasurementUnit, cm: string): TypedInUnit | undefined {
  return entry && entry.unit === unit && entry.cm === cm ? entry : undefined;
}

export const LENGTH_LABELS: Record<LengthKey, string> = {
  shoulderLength: "Shoulder length",
  neckToBack: "Neck to back",
  headToBack: "Head to back",
  neckLength: "Neck length",
};

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="block text-sm font-medium">
          {label}
        </label>
      ) : (
        <div className="text-sm font-medium">{label}</div>
      )}
      {children}
    </div>
  );
}

function LengthField({
  field,
  unit,
  draft,
  typed,
  onType,
}: {
  field: LengthKey;
  unit: MeasurementUnit;
  draft: MeasurementData;
  typed: TypedInUnit | undefined;
  onType: (field: LengthKey, text: string) => void;
}) {
  const id = useId();
  const cm = draft[field];
  const value = liveTyped(typed, unit, cm)?.text ?? displayMeasurement(cm, unit);
  return (
    <Field label={`${LENGTH_LABELS[field]} (${unit})`} htmlFor={id}>
      <Input id={id} inputMode="decimal" value={value} onChange={(e) => onType(field, e.target.value)} />
    </Field>
  );
}

export function MeasurementUnitToggle({
  unit,
  onChange,
}: {
  unit: MeasurementUnit;
  onChange: (unit: MeasurementUnit) => void;
}) {
  return (
    <Tabs value={unit} onValueChange={(v) => (v === "cm" || v === "in" ? onChange(v) : undefined)} className="w-auto">
      <TabsList aria-label="Measurement unit" collapsible={false} className="w-28">
        {MEASUREMENT_UNITS.map((u) => (
          <TabsTrigger key={u} value={u}>
            {u}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

export function ResultMeasurementsCard({
  draft,
  setDraft,
  forSomeoneElse,
  isFinal,
  suggestionLoading,
  deleting,
  saving,
  onRefreshSuggestion,
  onDelete,
  measuredBy,
  measuredByLocked,
}: {
  draft: MeasurementData;
  setDraft: Dispatch<SetStateAction<MeasurementData>>;
  forSomeoneElse: boolean;
  isFinal: boolean;
  suggestionLoading: boolean;
  deleting: boolean;
  saving: boolean;
  onRefreshSuggestion: () => void;
  onDelete?: () => void;
  measuredBy?: ReactNode;
  measuredByLocked?: boolean;
}) {
  const [unit, setUnit] = useMeasurementUnit();
  const [typed, setTyped] = useState<Partial<Record<LengthKey, TypedInUnit>>>({});

  const changeUnit = (next: MeasurementUnit) => {
    setTyped({});
    setUnit(next);
  };

  const typeLength = (field: LengthKey, text: string) => {
    const originalCm = liveTyped(typed[field], unit, draft[field])?.originalCm ?? draft[field];
    const cm = storedMeasurement(text, unit, originalCm);
    setTyped((p) => ({ ...p, [field]: { text, cm, unit, originalCm } }));
    setDraft((p) => ({ ...p, [field]: cm }));
  };

  const lengthField = (field: LengthKey) => (
    <LengthField field={field} unit={unit} draft={draft} typed={typed[field]} onType={typeLength} />
  );

  return (
    <Card className="p-4">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm font-medium">Measurements</div>
          <MeasurementUnitToggle unit={unit} onChange={changeUnit} />
        </div>
        <div className="grid grid-cols-2 gap-3 max-md:items-end sm:gap-4 lg:grid-cols-3">
          <div className="col-span-2 sm:col-span-1">
            <Field label="Name">
              <Input value={draft.name} onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))} />
              {forSomeoneElse ? (
                <p className="text-xs text-muted-foreground">
                  For someone else: this is their name and these are their answers, not the buyer&apos;s.
                </p>
              ) : null}
            </Field>
          </div>
          <Field label="Gender">
            <Input value={draft.gender} onChange={(e) => setDraft((p) => ({ ...p, gender: e.target.value }))} />
          </Field>
          <Field label="Age group">
            <Input value={draft.ageGroup} onChange={(e) => setDraft((p) => ({ ...p, ageGroup: e.target.value }))} />
          </Field>

          {lengthField("shoulderLength")}
          {lengthField("neckToBack")}
          {lengthField("headToBack")}
          {lengthField("neckLength")}

          <Field label="Blood pressure level">
            <Input
              value={draft.bloodPressureLevel}
              onChange={(e) => setDraft((p) => ({ ...p, bloodPressureLevel: e.target.value }))}
            />
          </Field>
          <Field label="Bed firmness">
            <Input value={draft.bedFirmness} onChange={(e) => setDraft((p) => ({ ...p, bedFirmness: e.target.value }))} />
          </Field>

          <Field label="Ear discomfort (side sleep)">
            <Select
              value={draft.earDiscomfortSideSleep}
              onValueChange={(v) => setDraft((p) => ({ ...p, earDiscomfortSideSleep: v as YesNoEmpty }))}
            >
              <SelectTrigger className="max-md:w-full max-md:min-w-0">
                <SelectValue placeholder="Select…" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">Unknown</SelectItem>
                <SelectItem value="yes">Yes</SelectItem>
                <SelectItem value="no">No</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Acid reflux">
            <Select value={draft.acidReflux} onValueChange={(v) => setDraft((p) => ({ ...p, acidReflux: v as YesNoEmpty }))}>
              <SelectTrigger className="max-md:w-full max-md:min-w-0">
                <SelectValue placeholder="Select…" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">Unknown</SelectItem>
                <SelectItem value="yes">Yes</SelectItem>
                <SelectItem value="no">No</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {measuredBy ? (
            <Field label="Measured by" htmlFor="measured-by">
              {measuredBy}
              {measuredByLocked ? (
                <p className="text-xs text-muted-foreground">Sent to the group, so it stays as sent.</p>
              ) : null}
            </Field>
          ) : null}
          <Field label="Answers">
            <div className="text-sm text-muted-foreground">{isFinal ? "Submitted" : "Draft, not submitted yet"}</div>
          </Field>
        </div>

        <Separator />

        <PageActions>
          <Button
            variant="secondary"
            className={pageActionWideClassName}
            onClick={onRefreshSuggestion}
            disabled={suggestionLoading || deleting || !hasMeasurements(draft)}
          >
            {suggestionLoading ? "Refreshing suggestion…" : "Refresh suggestion"}
          </Button>
          {onDelete ? (
            <Button
              variant="destructive"
              className={cn(pageActionClassName, "max-md:hidden")}
              onClick={onDelete}
              disabled={deleting || saving}
            >
              {deleting ? "Deleting…" : "Delete"}
            </Button>
          ) : null}
        </PageActions>
      </div>
    </Card>
  );
}
