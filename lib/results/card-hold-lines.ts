import { round2 } from "@/lib/commissions";

type HoldMember = {
  id: string;
  product_type: string | null;
  suggested_size: string | null;
  suggested_tier: string | null;
  suggested_length: string | null;
  authorized_amount: number | string | null;
};

export function holdLineName(row: HoldMember): string {
  return row.product_type === "bolster"
    ? `Mbolster ${row.suggested_length} hold`
    : `Mpillow ${row.suggested_size} ${row.suggested_tier} hold`;
}

export function cardHoldLines(
  anchor: HoldMember,
  companion: HoldMember | null,
): {
  total: number;
  lines: Array<{ name: string; amount: number }>;
  metadata: Record<string, string>;
} {
  const anchorAmount = Number(anchor.authorized_amount);
  if (!companion) {
    return {
      total: anchorAmount,
      lines: [{ name: holdLineName(anchor), amount: anchorAmount }],
      metadata: { result_id: anchor.id },
    };
  }
  const companionAmount = Number(companion.authorized_amount);
  return {
    total: round2(anchorAmount + companionAmount),
    lines: [
      { name: holdLineName(anchor), amount: anchorAmount },
      { name: holdLineName(companion), amount: companionAmount },
    ],
    metadata: {
      result_id: anchor.id,
      paired_result_id: companion.id,
      paired_result_amount: String(companionAmount),
    },
  };
}
