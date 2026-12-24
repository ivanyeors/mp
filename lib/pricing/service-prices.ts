import type { SupabaseClient } from "@supabase/supabase-js";

export const SERVICE_KEYS = ["measurement_premium", "measurement_basic", "readjustment", "home_visit"] as const;
export type ServiceKey = (typeof SERVICE_KEYS)[number];

export type ServicePrice = { msrp: number; costPrice: number | null; currency: string };
export type ServicePrices = Record<ServiceKey, ServicePrice>;
export type ServiceFee = Omit<ServicePrice, "costPrice">;
export type ServiceFees = Record<ServiceKey, ServiceFee>;

export const SERVICE_LABELS: Record<ServiceKey, string> = {
  measurement_premium: "Measurement service (Premium)",
  measurement_basic: "Measurement service (Basic)",
  readjustment: "Re-adjustment service",
  home_visit: "Home visit fee",
};

export const SERVICE_SKUS: Record<ServiceKey, string> = {
  measurement_premium: "SERVICE-MEASUREMENT-PREMIUM",
  measurement_basic: "SERVICE-MEASUREMENT-BASIC",
  readjustment: "SERVICE-READJUSTMENT",
  home_visit: "SERVICE-HOME-VISIT",
};

const PRICE_WHEN_NO_ROW: Partial<Record<ServiceKey, ServicePrice>> = {
  home_visit: { msrp: 0, costPrice: null, currency: "SGD" },
};

export function isServiceOffered(key: ServiceKey, msrp: number): boolean {
  return key !== "home_visit" || msrp > 0;
}

export function isServiceKey(value: unknown): value is ServiceKey {
  return typeof value === "string" && (SERVICE_KEYS as readonly string[]).includes(value);
}

type Row = { key: string; msrp: string | number | null; cost_price?: string | number | null; currency: string | null };

export function parseServicePrices(rows: Row[]): ServicePrices {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const out = {} as ServicePrices;
  for (const key of SERVICE_KEYS) {
    const row = byKey.get(key);
    const whenNoRow = PRICE_WHEN_NO_ROW[key];
    if (!row && whenNoRow) {
      out[key] = { ...whenNoRow };
      continue;
    }
    const msrp = row && row.msrp != null && row.msrp !== "" ? Number(row.msrp) : Number.NaN;
    if (!row || !Number.isFinite(msrp) || msrp < 0) {
      throw new Error(`service_prices is missing a valid price for "${key}"`);
    }
    const cost = row.cost_price == null ? null : Number(row.cost_price);
    out[key] = {
      msrp,
      costPrice: cost != null && Number.isFinite(cost) ? cost : null,
      currency: row.currency ?? "SGD",
    };
  }
  return out;
}

export async function loadServicePrices(admin: SupabaseClient): Promise<ServicePrices> {
  const { data, error } = await admin.from("service_prices").select("key, msrp, cost_price, currency");
  if (error) throw new Error(error.message);
  return parseServicePrices((data ?? []) as Row[]);
}

export async function loadServiceFees(admin: SupabaseClient): Promise<ServiceFees> {
  const { data, error } = await admin.from("service_prices").select("key, msrp, currency");
  if (error) throw new Error(error.message);
  const prices = parseServicePrices((data ?? []) as Row[]);
  const fees = {} as ServiceFees;
  for (const key of SERVICE_KEYS) fees[key] = { msrp: prices[key].msrp, currency: prices[key].currency };
  return fees;
}

export async function readHomeVisitPrice(admin: SupabaseClient): Promise<ServicePrice | null> {
  try {
    const { data, error } = await admin
      .from("service_prices")
      .select("msrp, cost_price, currency")
      .eq("key", "home_visit")
      .maybeSingle();
    if (error) throw new Error(error.message);
    const fee = Number(data?.msrp ?? 0);
    const cost = data?.cost_price == null ? null : Number(data.cost_price);
    return {
      msrp: Number.isFinite(fee) && fee > 0 ? fee : 0,
      costPrice: cost != null && Number.isFinite(cost) ? cost : null,
      currency: (data?.currency as string | null | undefined) ?? "SGD",
    };
  } catch (e) {
    console.error("[service-prices] the home visit fee could not be read:", e);
    return null;
  }
}

export async function readHomeVisitFee(admin: SupabaseClient): Promise<number | null> {
  return (await readHomeVisitPrice(admin))?.msrp ?? null;
}

export async function loadHomeVisitFee(admin: SupabaseClient): Promise<number> {
  return (await readHomeVisitFee(admin)) ?? 0;
}

export const READJUSTMENT_POLICY_KEYS = [
  "readjustment_free_visits",
  "readjustment_free_window_days",
] as const;

export type ReadjustmentPolicy = { freeVisits: number; freeWindowDays: number };

export const DEFAULT_READJUSTMENT_POLICY: ReadjustmentPolicy = { freeVisits: 1, freeWindowDays: 60 };

export const READJUSTMENT_POLICY_LIMITS = { freeVisits: 10, freeWindowDays: 365 } as const;

export const READJUSTMENT_MIN_FEE_CENTS = 50;

export function isValidReadjustmentFeeCents(cents: number): boolean {
  return cents === 0 || cents >= READJUSTMENT_MIN_FEE_CENTS;
}

const FEES_COLLECTED_BY_STAFF_ORDER: ReadonlySet<ServiceKey> = new Set(["readjustment", "home_visit"]);

export function isValidServiceFeeCents(key: ServiceKey, cents: number): boolean {
  return !FEES_COLLECTED_BY_STAFF_ORDER.has(key) || isValidReadjustmentFeeCents(cents);
}

function parseCount(raw: string | undefined, fallback: number, max: number): number {
  if (raw == null || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : fallback;
}

export function parseReadjustmentPolicy(stored: Record<string, string>): ReadjustmentPolicy {
  return {
    freeVisits: parseCount(
      stored.readjustment_free_visits,
      DEFAULT_READJUSTMENT_POLICY.freeVisits,
      READJUSTMENT_POLICY_LIMITS.freeVisits,
    ),
    freeWindowDays: parseCount(
      stored.readjustment_free_window_days,
      DEFAULT_READJUSTMENT_POLICY.freeWindowDays,
      READJUSTMENT_POLICY_LIMITS.freeWindowDays,
    ),
  };
}

export async function loadReadjustmentPolicy(admin: SupabaseClient): Promise<ReadjustmentPolicy> {
  const { data, error } = await admin
    .from("site_settings")
    .select("key, value")
    .in("key", [...READJUSTMENT_POLICY_KEYS]);
  if (error) throw new Error(error.message);
  const stored: Record<string, string> = {};
  for (const row of data ?? []) stored[row.key as string] = row.value as string;
  return parseReadjustmentPolicy(stored);
}
