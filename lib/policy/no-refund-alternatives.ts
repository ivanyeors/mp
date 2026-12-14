export const CUSTOMER_RETURN_RESOLUTIONS = ["exchange", "replacement"] as const;

export type AlternativeAction = "upgrade" | "readjust" | "convert";

export type NoRefundAlternative = { action: AlternativeAction; title: string; detail: string };

const READJUST: NoRefundAlternative = {
  action: "readjust",
  title: "Come back for a re-adjustment",
  detail: "We retune the height and firmness with you at our service centre.",
};

export function noRefundAlternatives(product: {
  productType: "pillow" | "bolster";
  tier: "basic" | "premium" | null;
}): NoRefundAlternative[] {
  if (product.productType === "bolster") return [READJUST];
  if (product.tier === "premium") {
    return [
      READJUST,
      {
        action: "convert",
        title: "Convert it into an Mbolster",
        detail: "We rebuild it as an Mbolster using its current fillings, free of charge.",
      },
    ];
  }
  if (product.tier === "basic") {
    return [
      {
        action: "upgrade",
        title: "Upgrade to Mpillow Premium",
        detail: "Pay the price difference and we upgrade your Mpillow Basic in person.",
      },
      READJUST,
    ];
  }
  return [READJUST];
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function alternativesWindowEnd(
  deliveredAt: string | null | undefined,
  windowDays: number,
  now: Date,
): Date | null {
  if (!deliveredAt) return null;
  const end = new Date(new Date(deliveredAt).getTime() + windowDays * DAY_MS);
  return now.getTime() > end.getTime() ? null : end;
}
