import { z } from "zod";

import { usesPostalCode } from "@/lib/shipping/countries";
import { SERVICE_KEYS, type ServiceKey } from "@/lib/pricing/service-prices";
import { OUTSIDE_STRIPE_METHODS, OUTSIDE_STRIPE_METHOD_LABELS } from "@/lib/ecommerce/outside-stripe";
import {
  MAX_LAYERS_PER_CELL,
  MAX_OFFSET_MM,
  MAX_PIECES_PER_CELL,
  SECTIONS,
  SUB_SECTIONS,
} from "@/lib/spatial-fillings/core";
import { lineDiscountLabel, round2, sgd } from "./line-discount";

export {
  LINE_TWICE_WITH_A_DISCOUNT,
  lineDiscountLabel,
  lineDiscountOff,
  lineDiscountTooMuch,
  round2,
} from "./line-discount";

export const PAY_LINK_LIFETIME_DAYS = 7;

export const STAFF_ORDER_PURPOSE = "staff_order";

export const MIN_CHARGE = 0.5;

export const MAX_GOODS_QUANTITY = 99;
export const MAX_SERVICE_QUANTITY = 20;
export const MAX_BUILDS = 20;
export const MAX_BUILD_PIECES = SECTIONS.length * SUB_SECTIONS.length * MAX_PIECES_PER_CELL;
export const NOTE_MAX = 500;
export const INTERNAL_NOTE_MAX = 1000;

const AddressSchema = z
  .object({
    recipient: z.string().trim().min(1, "Who receives it").max(120),
    line1: z.string().trim().min(1, "Address line 1").max(200),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().min(1, "City").max(100),
    state: z.string().trim().max(100).optional(),
    postal_code: z.string().trim().max(20).default(""),
    country: z.string().trim().toUpperCase().length(2).default("SG"),
    phone: z.string().trim().max(40).optional(),
  })
  .refine((a) => !usesPostalCode(a.country) || a.postal_code.length > 0, {
    message: "Postal code is required",
    path: ["postal_code"],
  });

export type StaffOrderAddress = z.infer<typeof AddressSchema>;

const BuildPlacementSchema = z.object({
  section: z.string().max(16).optional(),
  sub_section: z.string().max(16).optional(),
  slot: z.number().int().min(1),
  item_id: z.number().int().positive(),
  row_index: z.number().int().min(0).max(MAX_LAYERS_PER_CELL - 1).nullable().optional(),
  insert_order: z.number().int().min(1).nullable().optional(),
  offset_x_mm: z.number().int().min(-MAX_OFFSET_MM).max(MAX_OFFSET_MM).nullable().optional(),
  offset_y_mm: z.number().int().min(-MAX_OFFSET_MM).max(MAX_OFFSET_MM).nullable().optional(),
  made_of_item_id: z.number().int().positive().nullable().optional(),
});
export type StaffOrderBuildPlacement = z.infer<typeof BuildPlacementSchema>;

const inCents = (v: number) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6;

export const LineDiscountSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("percent"),
    value: z
      .number()
      .gt(0, "A discount has to take something off")
      .max(100, "A discount can't be more than 100%")
      .refine(inCents, "Use at most two decimal places"),
  }),
  z.object({
    kind: z.literal("amount"),
    value: z
      .number()
      .gt(0, "A discount has to take something off")
      .max(1_000_000)
      .refine(inCents, "Use whole cents"),
  }),
]);
export type LineDiscount = z.infer<typeof LineDiscountSchema>;

const BuildSchema = z.object({
  variant_id: z.string().uuid("A pillow or bolster in this order can't be found. Remove it and try again."),
  quantity: z.number().int().min(1).max(MAX_GOODS_QUANTITY),
  discount: LineDiscountSchema.optional(),
  filling_template_id: z.number().int().positive().nullable().default(null),
  cover_item_id: z.number().int().positive().nullable().default(null),
  case_item_id: z.number().int().positive().nullable().default(null),
  placements: z
    .array(BuildPlacementSchema)
    .min(1, "Put at least one filling in the build")
    .max(MAX_BUILD_PIECES, `A build holds at most ${MAX_BUILD_PIECES} filling pieces`),
});
export type StaffOrderBuildDraft = z.infer<typeof BuildSchema>;

const DraftFields = z.object({
  customer_id: z.string().uuid("Customer not found"),
  goods: z
    .array(
      z.object({
        variant_id: z.string().uuid("A product in this order can't be found. Remove it and try again."),
        quantity: z.number().int().min(1).max(MAX_GOODS_QUANTITY),
        discount: LineDiscountSchema.optional(),
      }),
    )
    .max(50)
    .default([]),
  builds: z.array(BuildSchema).max(MAX_BUILDS).default([]),
  services: z
    .array(
      z.object({
        key: z.enum(SERVICE_KEYS),
        quantity: z.number().int().min(1).max(MAX_SERVICE_QUANTITY),
        discount: LineDiscountSchema.optional(),
      }),
    )
    .max(SERVICE_KEYS.length * 2)
    .default([]),
  delivery: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("studio"), location_id: z.string().trim().min(1).max(64) }),
    z.object({
      kind: z.literal("ship"),
      shipping_method_id: z.string().uuid("Pick a delivery method"),
      address: AddressSchema,
    }),
  ]),
  code: z.string().trim().max(64).optional(),
  points: z.number().int("Use whole points").positive("Use at least one point").max(10_000_000).optional(),
  note: z.string().trim().max(NOTE_MAX).optional(),
  internal_note: z.string().trim().max(INTERNAL_NOTE_MAX).optional(),
});

export const PaidHowSchema = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("stripe"),
      payment_intent_id: z.string().regex(/^pi_[A-Za-z0-9_]+$/, "Pick a Stripe payment"),
    }),
    z.object({
      kind: z.literal("outside"),
      method: z.enum(OUTSIDE_STRIPE_METHODS),
      note: z.string().trim().max(NOTE_MAX).optional(),
    }),
  ])
  .refine((how) => how.kind !== "outside" || how.method !== "other" || Boolean(how.note), {
    message: "Say how it was paid",
    path: ["note"],
  });
export type PaidHow = z.infer<typeof PaidHowSchema>;

export type StripePaymentOption = {
  id: string;
  amount: number;
  currency: string;
  paidAt: string;
  method: string | null;
  description: string | null;
  email: string | null;
};

export function paidHowLabel(how: PaidHow): string {
  return how.kind === "stripe" ? `Stripe payment ${how.payment_intent_id}` : OUTSIDE_STRIPE_METHOD_LABELS[how.method];
}

const hasALine = (d: { goods: unknown[]; builds: unknown[]; services: unknown[] }) =>
  d.goods.length + d.builds.length + d.services.length > 0;
const NO_LINES = { message: "Add at least one product or service", path: ["goods"] };

export const StaffOrderDraftSchema = DraftFields.refine(hasALine, NO_LINES);
export type StaffOrderDraft = z.infer<typeof StaffOrderDraftSchema>;

export const CreateStaffOrderSchema = DraftFields.extend({
  send_email: z.boolean().default(true),
  paid: PaidHowSchema.optional(),
}).refine(hasALine, NO_LINES);
export type CreateStaffOrderInput = z.infer<typeof CreateStaffOrderSchema>;

export function mergeQuantities<K extends string, T extends Record<K, string> & { quantity: number }>(
  rows: readonly T[],
  key: K,
): T[] {
  const byKey = new Map<string, T>();
  for (const row of rows) {
    const seen = byKey.get(row[key]);
    if (seen) byKey.set(row[key], { ...seen, quantity: seen.quantity + row.quantity });
    else byKey.set(row[key], { ...row });
  }
  return [...byKey.values()];
}

export function mergeUndiscounted<
  K extends string,
  T extends Record<K, string> & { quantity: number; discount?: LineDiscount },
>(rows: readonly T[], key: K): T[] | null {
  const count = new Map<string, number>();
  for (const row of rows) count.set(row[key], (count.get(row[key]) ?? 0) + 1);
  if (rows.some((row) => row.discount && (count.get(row[key]) ?? 0) > 1)) return null;
  return mergeQuantities(rows, key);
}

export function isFreeTotal(total: number): boolean {
  return round2(total) <= 0;
}

export function discountsNote(lines: ReadonlyArray<{ name: string; discount: StaffOrderLineDiscount }>): {
  text: string;
  metadata: Array<{ line: string; kind: string; value: number; amount: number }>;
} | null {
  if (lines.length === 0) return null;
  return {
    text: lines.map((l) => `${l.name}: ${lineDiscountLabel(l.discount, sgd)} (−${sgd(l.discount.amount)})`).join("; "),
    metadata: lines.map((l) => ({ line: l.name, kind: l.discount.kind, value: l.discount.value, amount: l.discount.amount })),
  };
}

export type StaffOrderBuildSummary = {
  productType: "pillow" | "bolster";
  filling: string;
  adjusted: boolean;
  pieces: number;
  placedExtras: number;
  cover: string | null;
  case: string | null;
};

export type StaffOrderLineDiscount = LineDiscount & { amount: number };

export type StaffOrderLine =
  | {
      kind: "goods";
      variantId: string;
      productId: string;
      categoryId: string | null;
      sku: string;
      title: string;
      variantTitle: string | null;
      imageUrl: string | null;
      unitPrice: number;
      quantity: number;
      stockAvailable: number;
      build?: StaffOrderBuildSummary;
      discount?: StaffOrderLineDiscount;
    }
  | {
      kind: "service";
      serviceKey: ServiceKey;
      sku: string;
      title: string;
      unitPrice: number;
      quantity: number;
      discount?: StaffOrderLineDiscount;
    };

export function lineTotal(line: Pick<StaffOrderLine, "unitPrice" | "quantity">): number {
  return round2(line.unitPrice * line.quantity);
}

export function lineNet(line: Pick<StaffOrderLine, "unitPrice" | "quantity" | "discount">): number {
  return round2(lineTotal(line) - (line.discount?.amount ?? 0));
}

type Split = { goods: number; services: number; all: number };

function split(lines: readonly StaffOrderLine[], amount: (line: StaffOrderLine) => number): Split {
  let goods = 0;
  let services = 0;
  for (const line of lines) {
    if (line.kind === "goods") goods += amount(line);
    else services += amount(line);
  }
  return { goods: round2(goods), services: round2(services), all: round2(goods + services) };
}

export function subtotals(lines: readonly StaffOrderLine[]): Split {
  return split(lines, lineTotal);
}

export function lineDiscounts(lines: readonly StaffOrderLine[]): Split {
  return split(lines, (line) => line.discount?.amount ?? 0);
}

export type StaffOrderDeliverySummary =
  | { kind: "studio"; locationId: string; locationName: string }
  | { kind: "ship"; methodId: string; label: string };

export type StaffOrderPointsBalance = {
  available: number;
  partner: boolean;
  minRedeem: number;
  maxShare: number;
  buildsLive: boolean;
  buildsFrom: string | null;
};

export type StaffOrderPoints = { spent: number; discount: number; max: number };

export function buildsPointsNote(p: Pick<StaffOrderPointsBalance, "buildsLive" | "buildsFrom">): string | null {
  if (p.buildsLive) return null;
  if (!p.buildsFrom) return "Points can't be used on a pillow or bolster built to order.";
  const from = new Intl.DateTimeFormat("en-SG", {
    timeZone: "Asia/Singapore",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(p.buildsFrom));
  return `Points can't be used on a pillow or bolster built to order until ${from}, the day our points terms give.`;
}

export type StaffOrderQuoteView = {
  currency: "SGD";
  lines: StaffOrderLine[];
  goodsSubtotal: number;
  servicesSubtotal: number;
  subtotal: number;
  shippingAmount: number;
  discountAmount: number;
  lineDiscountAmount: number;
  codeDiscountAmount: number;
  discountCode: string | null;
  points: StaffOrderPoints | null;
  taxAmount: number;
  taxLabel: string | null;
  total: number;
  delivery: StaffOrderDeliverySummary;
};

export type PayLinkState = "payable" | "paid" | "closed" | "expired";

export const PAYABLE_STATUSES: ReadonlySet<string> = new Set(["pending", "payment_failed"]);

export function payLinkState(
  order: { status: string; paid_at: string | null },
  link: { expires_at: string },
  now: Date,
): PayLinkState {
  if (order.paid_at) return "paid";
  if (!PAYABLE_STATUSES.has(order.status)) return "closed";
  return Date.parse(link.expires_at) <= now.getTime() ? "expired" : "payable";
}

export function payLinkExpiry(now: Date): Date {
  return new Date(now.getTime() + PAY_LINK_LIFETIME_DAYS * 24 * 60 * 60 * 1000);
}

export function payLinkPath(token: string): string {
  return `/pay/${token}`;
}

export function payLinkInvoicePath(token: string): string {
  return `/api/pay/${token}/invoice`;
}

const TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isPayLinkToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}
