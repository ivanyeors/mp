"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { LayoutTemplate, Ruler } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StaffToolbox, type ToolSpec } from "@/components/configurator/staff-toolbox";
import { SaveFillingTemplate } from "@/components/configurator/save-filling-template";
import { XrayPackList } from "@/components/spatial/xray-pack-list";
import type { FillingItem } from "@/components/configurator/staff-assist-panel";
import { saveAffordance, type LoadedTemplate } from "@/lib/configurator/staff-assist";
import {
  bolsterPlacementsToRows,
  rowsToBolsterPlacements,
  type BolsterPlacement,
  type BolsterPlacementRow,
} from "@/lib/spatial-fillings/core";
import type { ColorOverrideRow } from "@/lib/spatial-fillings/color-overrides";
import { BOLSTER_LENGTHS, isBolsterLength, type BolsterLength } from "@/lib/results/addons";

type TemplateRow = { id: number; name: string };

const lengthLabel = (length: string) => length.charAt(0).toUpperCase() + length.slice(1);

export function StaffAssistBolsterPanel({
  length,
  placements,
  onPlacementsChange,
  loadedTemplate,
  onLoadTemplate,
  suggestedTemplateId = null,
  sessionFillingTemplateId,
  onItemsChange,
  onColorOverridesChange,
  onApplyLength,
}: {
  length: string;
  placements: BolsterPlacement[];
  onPlacementsChange: (next: BolsterPlacement[]) => void;
  loadedTemplate: LoadedTemplate | null;
  onLoadTemplate: (loaded: LoadedTemplate | null) => void;
  suggestedTemplateId?: number | null;
  sessionFillingTemplateId: number | null;
  onItemsChange?: (items: FillingItem[]) => void;
  onColorOverridesChange?: (overrides: ColorOverrideRow[]) => void;
  onApplyLength: (next: BolsterLength) => Promise<void>;
}) {
  const [pendingLength, setPendingLength] = useState<BolsterLength | null>(null);
  const [applying, setApplying] = useState(false);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [items, setItems] = useState<FillingItem[]>([]);
  const [catalogVersion, setCatalogVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/mp-config/assist?length=${encodeURIComponent(length)}`)
      .then((r) => r.json())
      .then(
        (d: {
          templates?: TemplateRow[];
          items?: FillingItem[];
          colorOverrides?: ColorOverrideRow[];
        }) => {
          if (cancelled) return;
          setTemplates(d.templates ?? []);
          setItems(d.items ?? []);
          onItemsChange?.(d.items ?? []);
          onColorOverridesChange?.(d.colorOverrides ?? []);
        },
      )
      .catch(() => {
        if (!cancelled) {
          setTemplates([]);
          setItems([]);
          onItemsChange?.([]);
          onColorOverridesChange?.([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [length, catalogVersion]);

  const loadTemplate = async (templateId: number) => {
    try {
      const res = await fetch(`/api/mp-config/assist?templateId=${templateId}`);
      const data = (await res.json()) as { placements?: BolsterPlacementRow[]; error?: string };
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Load failed");
      const loaded = rowsToBolsterPlacements(data.placements ?? []);
      onLoadTemplate({ id: templateId, placements: loaded });
      onPlacementsChange(loaded);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load template");
    }
  };

  const confirmLength = async () => {
    const next = pendingLength;
    setPendingLength(null);
    if (!next) return;
    setApplying(true);
    try {
      await onApplyLength(next);
    } finally {
      setApplying(false);
    }
  };

  const tools: ToolSpec[] = [
    {
      id: "length",
      label: "Length",
      icon: Ruler,
      value: length,
      options: BOLSTER_LENGTHS.map((l) => ({ value: l, label: lengthLabel(l) })),
      onSelect: (next) => {
        if (next !== length && isBolsterLength(next)) setPendingLength(next);
      },
      disabled: applying,
    },
    {
      id: "template",
      label: "Filling Template",
      icon: LayoutTemplate,
      layout: "list",
      value: loadedTemplate ? String(loadedTemplate.id) : "",
      options: templates.map((t) => ({
        value: String(t.id),
        label: t.id === suggestedTemplateId ? `${t.name} · Suggested` : t.name,
      })),
      onSelect: (v) => void loadTemplate(Number(v)),
      placeholder: templates.length === 0 ? "None for this length" : "Load template…",
    },
  ];

  const affordance = saveAffordance({ placements, loaded: loadedTemplate });
  const loadedName = loadedTemplate
    ? templates.find((t) => t.id === loadedTemplate.id)?.name ?? "this template"
    : null;

  return (
    <StaffToolbox
      tools={tools}
      action={
        affordance.dirty ? (
          <SaveFillingTemplate
            scope={{ length }}
            placements={bolsterPlacementsToRows(placements)}
            overwrite={
              affordance.canOverwrite && loadedTemplate && loadedName
                ? { id: loadedTemplate.id, name: loadedName }
                : null
            }
            onSaved={(templateId) => {
              onLoadTemplate({ id: templateId, placements });
              setCatalogVersion((v) => v + 1);
            }}
          />
        ) : null
      }
      status={
        loadedTemplate
          ? sessionFillingTemplateId !== null
            ? { label: "Matches template", tone: "synced" }
            : { label: "Edited", tone: "edited" }
          : null
      }
    >
      {placements.length > 0 && (
        <div className="mt-1.5 rounded-2xl border border-border/60 bg-background/70 px-2 shadow-xl backdrop-blur-xl">
          <XrayPackList placements={placements} onPlacementsChange={onPlacementsChange} items={items} />
        </div>
      )}
      <Dialog open={pendingLength !== null} onOpenChange={(open) => !open && setPendingLength(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change length?</DialogTitle>
            <DialogDescription>
              {pendingLength
                ? `Switching to ${lengthLabel(pendingLength)} clears the current fillings and loads that length's Filling Template as the starting mix. The price, case and add-ons change to ${lengthLabel(pendingLength)}'s.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingLength(null)}>
              Cancel
            </Button>
            <Button onClick={() => void confirmLength()} disabled={applying}>
              Change & clear fillings
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </StaffToolbox>
  );
}
