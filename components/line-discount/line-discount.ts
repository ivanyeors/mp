import { LineDiscountSchema, lineDiscountOff, round2, type LineDiscount } from "@/lib/staff-orders/shared";

export type LineDiscountReading =
    | { ok: true; discount: LineDiscount; off: number; left: number }
    | { ok: false; error: string | null };

const NUMBER = /^(\d+(\.\d*)?|\.\d+)$/;

export function readLineDiscount(
    kind: LineDiscount["kind"],
    text: string,
    gross: number,
    money: (n: number) => string,
): LineDiscountReading {
    const typed = text.trim();
    if (typed === "") return { ok: false, error: null };
    if (!NUMBER.test(typed)) return { ok: false, error: "Type a number." };
    const parsed = LineDiscountSchema.safeParse({ kind, value: Number(typed) });
    if (!parsed.success) return { ok: false, error: `${parsed.error.issues[0]?.message ?? "Check the discount"}.` };
    const off = lineDiscountOff(gross, parsed.data);
    if (off === null) return { ok: false, error: `That is more than this line's ${money(gross)}. Use 100% to make it free.` };
    if (off <= 0) return { ok: false, error: "That comes to nothing off this line." };
    return { ok: true, discount: parsed.data, off, left: round2(gross - off) };
}

export function lineDiscountHint(
    reading: LineDiscountReading,
    kind: LineDiscount["kind"],
    gross: number,
    money: (n: number) => string,
): string {
    if (!reading.ok) {
        if (reading.error) return reading.error;
        return kind === "percent" ? "100% makes this line free." : `Up to ${money(gross)}, the whole line.`;
    }
    return reading.left <= 0
        ? `Free: all ${money(gross)} comes off this line.`
        : `${money(reading.off)} off: this line comes to ${money(reading.left)}.`;
}
