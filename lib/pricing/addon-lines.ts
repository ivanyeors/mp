import { lineDiscountLabel, lineDiscountOff, round2 } from "@/lib/staff-orders/line-discount";
import type { LineDiscount, StaffOrderLineDiscount } from "@/lib/staff-orders/shared";

export type AddonCharge = { msrp: number | null; quantity: number; discount?: LineDiscount | null };

export type PricedAddonLine = {
  gross: number;
  off: number;
  net: number;
  tooMuch: boolean;
  applied: StaffOrderLineDiscount | null;
};

export function priceAddonLine(line: AddonCharge): PricedAddonLine {
  const gross = (line.msrp ?? 0) * line.quantity;
  if (!line.discount) return { gross, off: 0, net: gross, tooMuch: false, applied: null };
  const asked = lineDiscountOff(gross, line.discount);
  const off = asked ?? round2(gross);
  return {
    gross,
    off,
    net: round2(gross - off),
    tooMuch: asked === null,
    applied: off > 0 ? { ...line.discount, amount: off } : null,
  };
}

export function priceAddonLines(lines: ReadonlyArray<AddonCharge>): { gross: number; off: number } {
  let gross = 0;
  let off = 0;
  for (const line of lines) {
    const priced = priceAddonLine(line);
    gross += priced.gross;
    off += priced.off;
  }
  return { gross, off: round2(off) };
}

export function appliedDiscountLabel(applied: StaffOrderLineDiscount, money: (n: number) => string): string {
  return lineDiscountLabel(applied.kind === "amount" ? { kind: "amount", value: applied.amount } : applied, money);
}

export function withDiscountLabel(
  text: string,
  applied: StaffOrderLineDiscount | null | undefined,
  money: (n: number) => string,
): string {
  return applied ? `${text} (${appliedDiscountLabel(applied, money)})` : text;
}
