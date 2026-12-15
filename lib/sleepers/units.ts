import { answeredSleeperId, type Sleeper } from "@/lib/customer-pillow/people";

export type NamedProduct = "pillow" | "bolster";

export type AnswerRow = {
  order_item_id: string;
  unit: number | string;
  sleeper_id: string | null;
  answered_by: "customer" | "staff" | "result";
  removed_at: string | null;
  points_ledger_id?: string | null;
};

export type HeldLine = {
  orderId: string;
  orderItemId: string;
  productType: NamedProduct;
  title: string;
  quantity: number | string | null;
  returnedQuantity: number | string | null;
};

export type Choice = { sleeperId: string | null; name: string | null };

export type AskedUnit = {
  orderId: string;
  orderItemId: string;
  productType: NamedProduct;
  title: string;
  unit: number;
  of: number;
  saved: Choice | null;
  suggested: Choice | null;
  heldBy: string | null;
  pointsPaid: boolean;
};

const count = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

export function unitsHeld(line: Pick<HeldLine, "quantity" | "returnedQuantity">): number {
  return Math.max(0, count(line.quantity) - count(line.returnedQuantity));
}

export function askedUnits(lines: readonly HeldLine[], rows: readonly AnswerRow[], sleepers: readonly Sleeper[]): AskedUnit[] {
  const byKey = new Map(rows.map((r) => [`${r.order_item_id}#${count(r.unit)}`, r]));
  const nameOf = new Map(sleepers.map((s) => [s.id, s.name]));
  const choice = (row: AnswerRow): Choice => ({
    sleeperId: row.sleeper_id,
    name: row.sleeper_id === null ? null : (nameOf.get(row.sleeper_id) ?? null),
  });
  return lines.flatMap((line) => {
    const held = unitsHeld(line);
    return Array.from({ length: held }, (_, i) => {
      const unit = i + 1;
      const row = byKey.get(`${line.orderItemId}#${unit}`);
      const live = row && row.removed_at === null ? row : null;
      return {
        orderId: line.orderId,
        orderItemId: line.orderItemId,
        productType: line.productType,
        title: line.title,
        unit,
        of: held,
        saved: live && live.answered_by === "customer" ? choice(live) : null,
        suggested: live && live.answered_by !== "customer" ? choice(live) : null,
        heldBy: answeredSleeperId(
          row ? { orderItemId: line.orderItemId, unit, sleeperId: row.sleeper_id, removedAt: row.removed_at } : undefined,
          "customer",
        ),
        pointsPaid: Boolean(row?.points_ledger_id),
      };
    });
  });
}

export function unnamedUnits(units: readonly AskedUnit[]): AskedUnit[] {
  return units.filter((u) => u.saved === null);
}

export function unnamedSummary(
  units: readonly AskedUnit[],
  orders: readonly { id: string; orderNumber: string; paidAt: string }[],
): { pillows: number; bolsters: number; firstOrderNumber: string } | null {
  const open = unnamedUnits(units);
  const withOpen = new Set(open.map((u) => u.orderId));
  const first = [...orders].filter((o) => withOpen.has(o.id)).sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt))[0];
  if (!first) return null;
  return {
    pillows: open.filter((u) => u.productType === "pillow").length,
    bolsters: open.filter((u) => u.productType === "bolster").length,
    firstOrderNumber: first.orderNumber,
  };
}

export function unnamedLine(summary: { pillows: number; bolsters: number }): string {
  const parts = [
    summary.pillows ? `${summary.pillows} ${summary.pillows === 1 ? "pillow" : "pillows"}` : null,
    summary.bolsters ? `${summary.bolsters} ${summary.bolsters === 1 ? "bolster" : "bolsters"}` : null,
  ].filter(Boolean);
  const total = summary.pillows + summary.bolsters;
  return `${parts.join(" and ")} ${total === 1 ? "still needs" : "still need"} a name. Tell us who ${total === 1 ? "it is" : "each one is"} for.`;
}
