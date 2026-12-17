"use client";

import { Check, Minus, Plus, UserCheck } from "lucide-react";

import { Button } from "@/components/ui/button";

export type AddonOption = {
  item_id: number;
  name: string;
  msrp: number;
  currency: string;
  image_url?: string | null;
  group?: string;
};

const MAX_QUANTITY = 20;

function AddonThumb({ addon }: { addon: AddonOption }) {
  return (
    addon.image_url && (
      <img src={addon.image_url} alt="" className="size-12 shrink-0 rounded-md border object-cover" />
    )
  );
}

function AddonQuantityRow({
  addon,
  quantity,
  onQuantity,
}: {
  addon: AddonOption;
  quantity: number;
  onQuantity: (quantity: number) => void;
}) {
  return (
    <div
      className={`flex w-full items-center justify-between gap-3 rounded-lg border-2 p-3 ${
        quantity > 0 ? "border-primary bg-primary/5" : "border-border"
      }`}
    >
      <span className="flex min-w-0 items-center gap-3">
        <AddonThumb addon={addon} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{addon.name}</span>
          <span className="block text-sm tabular-nums text-muted-foreground">
            {addon.currency} {addon.msrp.toFixed(2)} each
          </span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11"
          aria-label={`One fewer ${addon.name}`}
          disabled={quantity <= 0}
          onClick={() => onQuantity(quantity - 1)}
        >
          <Minus className="size-4" aria-hidden />
        </Button>
        <span className="w-7 text-center text-sm font-medium tabular-nums" aria-live="polite">
          <span className="sr-only">{addon.name} quantity </span>
          {quantity}
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11"
          aria-label={`One more ${addon.name}`}
          disabled={quantity >= MAX_QUANTITY}
          onClick={() => onQuantity(quantity + 1)}
        >
          <Plus className="size-4" aria-hidden />
        </Button>
      </span>
    </div>
  );
}

export function AddonOptionList({
  addons,
  selectedIds,
  quantities,
  onQuantity,
}: {
  addons: AddonOption[];
  selectedIds: Set<number>;
  quantities: Readonly<Record<number, number>>;
  onQuantity: (itemId: number, quantity: number) => void;
}) {
  const fitted = addons.filter((a) => !a.group);
  const groups = [...new Set(addons.flatMap((a) => (a.group ? [a.group] : [])))];
  return (
    <div className="space-y-2">
      {fitted.map((a) => (
        <AddonOptionButton
          key={a.item_id}
          addon={a}
          selected={selectedIds.has(a.item_id)}
          onToggle={() => onQuantity(a.item_id, selectedIds.has(a.item_id) ? 0 : 1)}
        />
      ))}
      {groups.map((group) => (
        <div key={group} role="group" aria-label={group} className="space-y-2 pt-2">
          <p className="text-sm font-medium text-muted-foreground">{group}</p>
          {addons
            .filter((a) => a.group === group)
            .map((a) => (
              <AddonQuantityRow
                key={a.item_id}
                addon={a}
                quantity={selectedIds.has(a.item_id) ? (quantities[a.item_id] ?? 1) : 0}
                onQuantity={(quantity) => onQuantity(a.item_id, quantity)}
              />
            ))}
        </div>
      ))}
    </div>
  );
}

export function AddonOptionButton({
  addon,
  selected,
  onToggle,
}: {
  addon: AddonOption;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`flex w-full items-center justify-between gap-3 rounded-lg border-2 p-3 text-left transition-all hover:border-primary/50 ${
        selected ? "border-primary bg-primary/5" : "border-border"
      }`}
    >
      <span className="flex min-w-0 items-center gap-3">
        <AddonThumb addon={addon} />
        <span className="truncate text-sm font-medium">{addon.name}</span>
      </span>
      <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
        {addon.currency} {addon.msrp.toFixed(2)}
        {selected && <Check className="ml-2 inline size-4 text-primary" />}
      </span>
    </button>
  );
}

export function SelectedAddonPreviews({
  addons,
  selectedIds,
}: {
  addons: AddonOption[];
  selectedIds: Set<number>;
}) {
  const selected = addons.filter((a) => selectedIds.has(a.item_id) && a.image_url);
  if (selected.length === 0) return null;
  return (
    <div className="flex flex-col items-center gap-2 lg:flex-row lg:justify-center">
      {selected.map((a) => (
        <img
          key={a.item_id}
          src={a.image_url!}
          alt={a.name}
          title={a.name}
          className="size-14 rounded-lg border border-white/40 bg-white object-cover shadow-sm"
        />
      ))}
    </div>
  );
}

export function AddonReviewNotice({ chargedAfterReview }: { chargedAfterReview: boolean }) {
  return (
    <div role="note" className="flex gap-2.5 rounded-lg bg-muted/50 p-3 text-sm">
      <UserCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="space-y-0.5">
        <p className="font-medium">Add-ons are reviewed by your pillow advisor</p>
        <p className="text-muted-foreground">
          Each one is checked against your measurements before your build is made, and
          your advisor has the final say.
          {chargedAfterReview ? " If one is left out, you are not charged for it." : null}
        </p>
      </div>
    </div>
  );
}
