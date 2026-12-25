import type { SupabaseClient } from "@supabase/supabase-js";

import { isPartnerCustomer, readPointsBalance, readPointsSettings } from "@/lib/points/server";
import { inPersonPointsFrom, inPersonPointsLive, pointsLive } from "@/lib/points/settings";
import {
  POINTS_DISABLED_ERROR,
  POINTS_PARTNER_ERROR,
  pointsAllowance,
  validatePointsRequest,
  type ReserveOutcome,
} from "@/lib/points/spend";
import { formatPoints } from "@/lib/points/value";
import {
  buildsPointsNote,
  lineNet,
  round2,
  type StaffOrderLine,
  type StaffOrderPoints,
  type StaffOrderPointsBalance,
} from "@/lib/staff-orders/shared";

export async function readStaffOrderPoints(
  admin: SupabaseClient,
  customerId: string,
  now: Date = new Date(),
): Promise<StaffOrderPointsBalance | null> {
  const settings = await readPointsSettings(admin);
  if (!pointsLive(settings, now)) return null;
  const [partner, balance] = await Promise.all([
    isPartnerCustomer(admin, customerId),
    readPointsBalance(admin, customerId),
  ]);
  return {
    available: Math.max(0, balance.available),
    partner,
    minRedeem: settings.minRedeem,
    maxShare: settings.maxShare,
    buildsLive: inPersonPointsLive(settings, now),
    buildsFrom: inPersonPointsFrom(settings)?.toISOString() ?? null,
  };
}

export function pointsBase(lines: readonly StaffOrderLine[], codeDiscount: number, buildsLive: boolean): number {
  const goods = lines
    .filter((l) => l.kind === "goods" && (buildsLive || !l.build))
    .reduce((total, l) => total + lineNet(l), 0);
  return Math.max(0, round2(goods - codeDiscount));
}

export type PointsOnOrder = { ok: true; points: StaffOrderPoints | null } | { ok: false; status: number; error: string };

export async function quoteOrderPoints(
  admin: SupabaseClient,
  p: {
    customerId: string;
    customerName: string;
    asked: number | undefined;
    lines: readonly StaffOrderLine[];
    codeDiscount: number;
    now: Date;
  },
): Promise<PointsOnOrder> {
  const refuse = (status: number, error: string): PointsOnOrder => ({ ok: false, status, error });
  let balance: StaffOrderPointsBalance | null;
  try {
    balance = await readStaffOrderPoints(admin, p.customerId, p.now);
  } catch (err) {
    console.error(`[staff-order] Could not read the points of ${p.customerId}:`, err);
    return p.asked
      ? refuse(503, "The customer's points could not be read. Try again, or remove the points.")
      : { ok: true, points: null };
  }
  if (!balance) return p.asked ? refuse(409, POINTS_DISABLED_ERROR) : { ok: true, points: null };
  if (balance.partner) return p.asked ? refuse(409, POINTS_PARTNER_ERROR) : { ok: true, points: null };

  const allowance = {
    available: balance.available,
    productsAfterCoupon: pointsBase(p.lines, p.codeDiscount, balance.buildsLive),
    minRedeem: balance.minRedeem,
    maxShare: balance.maxShare,
  };
  const max = pointsAllowance(allowance) ?? 0;
  if (!p.asked) return { ok: true, points: { spent: 0, discount: 0, max } };

  if (p.asked > balance.available) {
    return refuse(400, `${p.customerName} has ${formatPoints(balance.available)} to use.`);
  }
  const check = validatePointsRequest(p.asked, allowance);
  if (!check.ok) {
    const note = p.lines.some((l) => l.kind === "goods" && l.build) ? buildsPointsNote(balance) : null;
    return refuse(400, [check.error, note].filter(Boolean).join(" "));
  }
  return { ok: true, points: { spent: check.points, discount: check.discount, max } };
}

export function staffReserveRefusal(outcome: Exclude<ReserveOutcome, "reserved">): string {
  switch (outcome) {
    case "insufficient":
      return "The customer's points balance has changed. Check the points and try again.";
    case "partner":
      return POINTS_PARTNER_ERROR;
    case "disabled":
      return POINTS_DISABLED_ERROR;
    default:
      return "The points could not be used, so the order was not made. Try again, or remove the points.";
  }
}
