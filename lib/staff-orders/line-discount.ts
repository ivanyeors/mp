import type { LineDiscount } from "./shared";

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function lineDiscountOff(gross: number, discount: LineDiscount): number | null {
  if (discount.kind === "percent") return round2((gross * Math.min(discount.value, 100)) / 100);
  return round2(discount.value) > round2(gross) ? null : round2(discount.value);
}

export function lineDiscountLabel(discount: LineDiscount, money: (n: number) => string): string {
  if (discount.kind === "amount") return `${money(discount.value)} off`;
  return discount.value >= 100 ? "Free" : `${Number(discount.value.toFixed(2))}% off`;
}

export const sgd = (n: number) => `S$${n.toFixed(2)}`;

export const LINE_TWICE_WITH_A_DISCOUNT =
  "A line with a discount is in this order twice. Keep it on one line and try again.";

export function lineDiscountTooMuch(name: string, gross: number, asked: LineDiscount): string {
  return `${name} comes to ${sgd(gross)}, so ${sgd(asked.value)} can't come off it. Take less off, or use 100% to make it free.`;
}
