import type { BolsterVariant } from "@/lib/types/customization";

type VariantLabel = { title: string | null; option1: string | null; sku: string | null };

const LETTER_TO_LENGTH: Record<string, BolsterVariant> = { S: "short", M: "medium", L: "long" };

export function bolsterLengthOfVariant(variant: VariantLabel): BolsterVariant | null {
  for (const field of [variant.option1, variant.title, variant.sku]) {
    if (!field) continue;
    const lower = field.toLowerCase();
    if (lower.includes("short") || /\bs\b/.test(lower)) return "short";
    if (lower.includes("long") || /\bl\b/.test(lower)) return "long";
    if (lower.includes("medium") || /\bm\b/.test(lower)) return "medium";
    const mapped = LETTER_TO_LENGTH[field.toUpperCase()];
    if (mapped) return mapped;
  }
  return null;
}

export function variantForBolsterLength<V extends VariantLabel>(
  variants: readonly V[],
  length: BolsterVariant,
): V | null {
  const sole = variants.length === 1 ? variants[0]! : null;
  return (
    variants.find((v) => bolsterLengthOfVariant(v) === length) ??
    (sole && bolsterLengthOfVariant(sole) === null ? sole : null)
  );
}
