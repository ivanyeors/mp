"use client";

import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useMeasurementUnit } from "@/hooks/use-measurement-unit";
import type {
  BolsterAnswers,
  PairedMbolsterSummary,
  PairedMpillowSummary,
} from "@/lib/results/admin/detail-pair";
import { displayMeasurement, formatHeight, type MeasurementUnit } from "@/lib/results/measurement-units";
import { cn } from "@/lib/utils";
import { MeasurementUnitToggle } from "./result-measurements-card";

const tileClassName =
  "rounded-md border bg-muted/30 p-3 max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:p-0";

const linkClassName =
  "font-medium underline underline-offset-2 active:opacity-60 max-md:inline-flex max-md:min-h-11 max-md:items-center";

function statusLabel(status: string | null | undefined): string {
  if (!status) return "Draft";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function humanize(value: string): string {
  const spaced = value.replace(/_/g, " ").replace(/(?<!\d)-(?!\d)/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={tileClassName}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-sm font-medium">{children}</div>
    </div>
  );
}

function heightText(cm: number | null, unit: MeasurementUnit): string {
  return cm == null ? "Height not recorded" : formatHeight(cm, unit);
}

export function ProductBadge({ label }: { label: string }) {
  return (
    <Badge variant="outline" className="text-sm">
      {label}
    </Badge>
  );
}

export function PairSwitcher({
  selfIsBolster,
  selfStatus,
  partnerId,
  partnerStatus,
  href,
  children,
}: {
  selfIsBolster: boolean;
  selfStatus: string | null | undefined;
  partnerId: string;
  partnerStatus: string | null | undefined;
  href: (id: string) => string;
  children?: ReactNode;
}) {
  const items = [
    { key: "pillow", label: "Mpillow", current: !selfIsBolster },
    { key: "bolster", label: "Mbolster", current: selfIsBolster },
  ];
  return (
    <nav aria-label="Paired build" className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:max-w-md">
        {items.map((item) => {
          const status = statusLabel(item.current ? selfStatus : partnerStatus);
          const inner = (
            <>
              <span className="block text-sm font-medium">{item.label}</span>
              <span className="block text-xs text-muted-foreground">{status}</span>
            </>
          );
          return item.current ? (
            <span
              key={item.key}
              aria-current="page"
              className="rounded-md border-2 border-primary bg-primary/5 px-3 py-2"
            >
              {inner}
            </span>
          ) : (
            <a
              key={item.key}
              href={href(partnerId)}
              className="min-h-11 rounded-md border px-3 py-2 transition-colors hover:bg-muted/50 active:bg-press"
            >
              {inner}
            </a>
          );
        })}
      </div>
      {children}
    </nav>
  );
}

export function MbolsterSummaryCard({
  summary,
  href,
}: {
  summary: PairedMbolsterSummary;
  href: (id: string) => string;
}) {
  const [unit] = useMeasurementUnit();
  const canAssign = summary.status === "held";
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm font-medium">Mbolster</div>
        <a className={cn(linkClassName, "text-sm")} href={href(summary.id) + (canAssign ? "#assignment" : "")}>
          {canAssign ? "Assign the Mbolster" : "Open the Mbolster"}
        </a>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Tile label="Status">{statusLabel(summary.status)}</Tile>
        <Tile label="Height">{heightText(summary.height_cm, unit)}</Tile>
        <Tile label={summary.length_assigned ? "Assigned length" : "Suggested length"}>
          <span className="capitalize">{summary.length ?? "—"}</span>
        </Tile>
        <Tile label="Case">{summary.case_name ?? "—"}</Tile>
        <Tile label="Filling template">{summary.filling_template ?? "—"}</Tile>
        {summary.pieces > 0 ? (
          <Tile label="Filling mix">
            {summary.pieces} piece{summary.pieces === 1 ? "" : "s"}
          </Tile>
        ) : null}
      </div>
    </Card>
  );
}

export function MpillowSummaryCard({
  summary,
  href,
}: {
  summary: PairedMpillowSummary;
  href: (id: string) => string;
}) {
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm font-medium">Mpillow</div>
        <a className={cn(linkClassName, "text-sm")} href={href(summary.id)}>
          Open the Mpillow
        </a>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Tile label="Status">{statusLabel(summary.status)}</Tile>
        <Tile label="Tier">
          <span className="capitalize">{summary.tier ?? "—"}</span>
        </Tile>
        <Tile label="Size">{summary.size ?? "—"}</Tile>
      </div>
    </Card>
  );
}

export function BolsterAnswersCard({ answers, actions }: { answers: BolsterAnswers; actions?: ReactNode }) {
  const [unit, setUnit] = useMeasurementUnit();
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm font-medium">Mbolster answers</div>
        <MeasurementUnitToggle unit={unit} onChange={setUnit} />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Tile label="Height">{heightText(answers.height_cm, unit)}</Tile>
        <Tile label="Sleep position">{answers.sleep_position ? humanize(answers.sleep_position) : "—"}</Tile>
        <Tile label="Suggested length">
          {answers.band ? (
            <>
              Height band <span className="capitalize">{answers.band}</span> →{" "}
              <span className="capitalize">{answers.length ?? "—"}</span>
            </>
          ) : (
            <span className="capitalize">{answers.length ?? "—"}</span>
          )}
        </Tile>
      </div>
      {actions}
    </Card>
  );
}

const ANCHOR_FIELDS: Array<{ key: string; label: string; length?: boolean }> = [
  { key: "name", label: "Name" },
  { key: "gender", label: "Gender" },
  { key: "ageGroup", label: "Age group" },
  { key: "shoulderLength", label: "Shoulder length", length: true },
  { key: "neckToBack", label: "Neck to back", length: true },
  { key: "headToBack", label: "Head to back", length: true },
  { key: "neckLength", label: "Neck length", length: true },
  { key: "bloodPressureLevel", label: "Blood pressure level" },
  { key: "bedFirmness", label: "Bed firmness" },
  { key: "earDiscomfortSideSleep", label: "Ear discomfort (side sleep)" },
  { key: "acidReflux", label: "Acid reflux" },
];

export function AnchorAnswersCard({ answers, anchorHref }: { answers: Record<string, unknown>; anchorHref: string }) {
  const [unit] = useMeasurementUnit();
  return (
    <Card className="space-y-3 p-4">
      <div>
        <div className="text-sm font-medium">Customer details</div>
        <p className="text-sm text-muted-foreground">
          These are the Mpillow&apos;s answers, shown here read-only.{" "}
          <a className={linkClassName} href={anchorHref}>
            Edit them on the Mpillow
          </a>
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {ANCHOR_FIELDS.map((f) => {
          const raw = answers[f.key];
          const text = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw);
          const shown = !text ? "—" : f.length ? `${displayMeasurement(text, unit)} ${unit}` : f.key === "name" ? text : humanize(text);
          return (
            <div key={f.key} className={tileClassName}>
              <dt className="text-xs text-muted-foreground">{f.label}</dt>
              <dd className="text-sm font-medium">{shown}</dd>
            </div>
          );
        })}
      </dl>
    </Card>
  );
}
