"use client";

import { Check, Minus, Plus, UserCheck } from "lucide-react";
import { useState } from "react";

import { LineDiscountEditor } from "@/components/line-discount/line-discount-editor";
import { DiscountedLinePrice, LineDiscountMenu, LineDiscountNote } from "@/components/line-discount/line-discount-menu";
import { Button } from "@/components/ui/button";
import { round2, type LineDiscount } from "@/lib/staff-orders/shared";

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

type RowDiscount = { discount: LineDiscount | undefined; onDiscount?: (discount: LineDiscount | undefined) => void };

const moneyOf = (addon: AddonOption) => (n: number) => `${addon.currency} ${n.toFixed(2)}`;

function useRowDiscount(addon: AddonOption, quantity: number, { discount, onDiscount }: RowDiscount) {
  const [editing, setEditing] = useState(false);
  if (editing && quantity <= 0) setEditing(false);
  const menuId = `addon-menu-${addon.item_id}`;
  const inputId = `addon-discount-${addon.item_id}`;
  const close = () => {
    setEditing(false);
    document.getElementById(menuId)?.focus();
  };
  const offered = onDiscount != null && quantity > 0;
  return {
    menu: offered ? (
      <LineDiscountMenu
        menuId={menuId}
        inputId={inputId}
        name={addon.name}
        discounted={discount != null}
        className="size-11 shrink-0"
        onEdit={() => setEditing(true)}
        onRemove={() => {
          onDiscount(undefined);
          setEditing(false);
        }}
      />
    ) : null,
    editor:
      offered && editing ? (
        <div className="px-3 pb-3">
          <LineDiscountEditor
            inputId={inputId}
            name={addon.name}
            gross={round2(addon.msrp * quantity)}
            initial={discount}
            money={moneyOf(addon)}
            onApply={(next) => {
              onDiscount(next);
              close();
            }}
            onCancel={close}
          />
        </div>
      ) : null,
  };
}

function rowClassName(added: boolean) {
  return `w-full rounded-lg border-2 ${added ? "border-primary bg-primary/5" : "border-border"}`;
}

function AddonQuantityRow({
  addon,
  quantity,
  onQuantity,
  ...given
}: {
  addon: AddonOption;
  quantity: number;
  onQuantity: (quantity: number) => void;
} & RowDiscount) {
  const { menu, editor } = useRowDiscount(addon, quantity, given);
  const gross = round2(addon.msrp * quantity);
  const discount = quantity > 0 ? given.discount : undefined;
  const money = moneyOf(addon);
  return (
    <div className={rowClassName(quantity > 0)} data-addon-row={addon.item_id}>
      <div className={`flex items-center justify-between gap-3 p-3 ${menu ? "pr-1" : ""}`}>
        <span className="flex min-w-0 items-center gap-3">
          <AddonThumb addon={addon} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{addon.name}</span>
            <span className="block text-sm tabular-nums text-muted-foreground">
              {money(addon.msrp)} each
              <LineDiscountNote gross={gross} discount={discount} money={money} />
            </span>
            {discount ? (
              <span className="block tabular-nums">
                <DiscountedLinePrice gross={gross} discount={discount} money={money} />
              </span>
            ) : null}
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
          {menu}
        </span>
      </div>
      {editor}
    </div>
  );
}

export function AddonOptionList({
  addons,
  selectedIds,
  quantities,
  onQuantity,
  discounts = {},
  onDiscount,
}: {
  addons: AddonOption[];
  selectedIds: Set<number>;
  quantities: Readonly<Record<number, number>>;
  onQuantity: (itemId: number, quantity: number) => void;
  discounts?: Readonly<Record<number, LineDiscount>>;
  onDiscount?: (itemId: number, discount: LineDiscount | undefined) => void;
}) {
  const fitted = addons.filter((a) => !a.group);
  const groups = [...new Set(addons.flatMap((a) => (a.group ? [a.group] : [])))];
  const rowDiscount = (a: AddonOption): RowDiscount => ({
    discount: discounts[a.item_id],
    onDiscount: onDiscount && ((discount) => onDiscount(a.item_id, discount)),
  });
  return (
    <div className="space-y-2">
      {fitted.map((a) => (
        <AddonOptionButton
          key={a.item_id}
          addon={a}
          selected={selectedIds.has(a.item_id)}
          quantity={quantities[a.item_id] ?? 1}
          onToggle={() => onQuantity(a.item_id, selectedIds.has(a.item_id) ? 0 : 1)}
          {...rowDiscount(a)}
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
                {...rowDiscount(a)}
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
  quantity,
  onToggle,
  ...given
}: {
  addon: AddonOption;
  selected: boolean;
  quantity: number;
  onToggle: () => void;
} & RowDiscount) {
  const { menu, editor } = useRowDiscount(addon, selected ? quantity : 0, given);
  const gross = round2(addon.msrp * (selected ? quantity : 1));
  const discount = selected ? given.discount : undefined;
  const money = moneyOf(addon);
  return (
    <div
      className={`${rowClassName(selected)} transition-all hover:border-primary/50`}
      data-addon-row={addon.item_id}
    >
      <div className="flex items-center">
        <button
          type="button"
          onClick={onToggle}
          className={`flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-md p-3 text-left ${
            menu ? "pr-1" : ""
          }`}
        >
          <span className="flex min-w-0 items-center gap-3">
            <AddonThumb addon={addon} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{addon.name}</span>
              {discount ? (
                <span className="block text-sm tabular-nums text-muted-foreground">
                  {money(addon.msrp)}
                  <LineDiscountNote gross={gross} discount={discount} money={money} />
                </span>
              ) : null}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2 text-sm tabular-nums text-muted-foreground">
            {discount ? (
              <span className="text-right text-foreground">
                <DiscountedLinePrice gross={gross} discount={discount} money={money} />
              </span>
            ) : (
              money(gross)
            )}
            {selected && <Check className="size-4 text-primary" />}
          </span>
        </button>
        {menu ? <span className="pr-1">{menu}</span> : null}
      </div>
      {editor}
    </div>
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
