import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_READJUSTMENT_POLICY,
  isServiceKey,
  isServiceOffered,
  loadHomeVisitFee,
  readHomeVisitFee,
  loadServiceFees,
  parseReadjustmentPolicy,
  parseServicePrices,
} from "@/lib/pricing/service-prices";
import { fakeSupabaseAdmin } from "@/lib/supabase/__tests__/fake-admin";

const rows = [
  { key: "measurement_premium", msrp: "50.00", cost_price: null, currency: "SGD" },
  { key: "measurement_basic", msrp: 30, cost_price: "5.50", currency: "SGD" },
  { key: "readjustment", msrp: "30.00", cost_price: null, currency: null },
];

describe("parseServicePrices", () => {
  it("reads a stored home visit fee", () => {
    const prices = parseServicePrices([...rows, { key: "home_visit", msrp: "25.50", cost_price: "4.00", currency: "SGD" }]);
    expect(prices.home_visit).toEqual({ msrp: 25.5, costPrice: 4, currency: "SGD" });
  });

  it("reads a missing home visit row as $0: the code ships before its migration", () => {
    expect(parseServicePrices(rows).home_visit).toEqual({ msrp: 0, costPrice: null, currency: "SGD" });
  });

  it.each(["measurement_premium", "measurement_basic", "readjustment"])("still throws when %s has no row", (key) => {
    const others = [...rows, { key: "home_visit", msrp: 25, cost_price: null, currency: "SGD" }].filter((r) => r.key !== key);
    expect(() => parseServicePrices(others)).toThrow(key);
  });

  it("throws on a stored home visit fee that is not a price", () => {
    expect(() =>
      parseServicePrices([...rows, { key: "home_visit", msrp: -1, cost_price: null, currency: "SGD" }]),
    ).toThrow(/home_visit/);
  });

  it("reads the measurement and re-adjustment services", () => {
    const prices = parseServicePrices(rows);
    expect(prices.measurement_premium).toEqual({ msrp: 50, costPrice: null, currency: "SGD" });
    expect(prices.measurement_basic).toEqual({ msrp: 30, costPrice: 5.5, currency: "SGD" });
    expect(prices.readjustment.currency).toBe("SGD");
  });

  it("throws rather than pricing a missing service at zero", () => {
    expect(() => parseServicePrices(rows.slice(0, 2))).toThrow(/readjustment/);
  });

  it("throws on a null or negative MSRP", () => {
    expect(() =>
      parseServicePrices([...rows.slice(0, 2), { key: "readjustment", msrp: null, cost_price: null, currency: "SGD" }]),
    ).toThrow();
    expect(() =>
      parseServicePrices([...rows.slice(0, 2), { key: "readjustment", msrp: -1, cost_price: null, currency: "SGD" }]),
    ).toThrow();
  });

  it("ignores unknown keys", () => {
    expect(() =>
      parseServicePrices([...rows, { key: "doorstep", msrp: 250, cost_price: null, currency: "SGD" }]),
    ).not.toThrow();
  });
});

describe("loadHomeVisitFee", () => {
  const db = (service_prices: Array<Record<string, unknown>>) => fakeSupabaseAdmin({ service_prices }) as unknown as SupabaseClient;
  const answering = (maybeSingle: () => Promise<unknown>) =>
    ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) }) as unknown as SupabaseClient;

  it("reads the fee, and only that row", async () => {
    expect(await loadHomeVisitFee(db([...rows, { key: "home_visit", msrp: "25.50" }]))).toBe(25.5);
    expect(await loadHomeVisitFee(db([{ key: "home_visit", msrp: 40 }]))).toBe(40);
  });

  it("is 0 when the row is missing", async () => {
    expect(await loadHomeVisitFee(db(rows))).toBe(0);
  });

  it("is 0 when the read fails or throws, and says so in the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await loadHomeVisitFee(answering(async () => ({ data: null, error: { message: "down" } })))).toBe(0);
    expect(await loadHomeVisitFee(answering(() => Promise.reject(new Error("fetch failed"))))).toBe(0);
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it("can tell a failed read from a fee of 0", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readHomeVisitFee(answering(async () => ({ data: null, error: { message: "down" } })))).toBeNull();
    expect(await readHomeVisitFee(db(rows))).toBe(0);
    log.mockRestore();
  });
});

describe("loadServiceFees", () => {
  it("works on a database without the home visit row", async () => {
    const fees = await loadServiceFees(fakeSupabaseAdmin({ service_prices: rows }) as unknown as SupabaseClient);
    expect(fees.home_visit).toEqual({ msrp: 0, currency: "SGD" });
    expect(fees.readjustment.msrp).toBe(30);
  });
});

describe("isServiceOffered", () => {
  it("offers a home visit only above $0, and every other service at any price", () => {
    expect(isServiceOffered("home_visit", 0)).toBe(false);
    expect(isServiceOffered("home_visit", 25)).toBe(true);
    expect(isServiceOffered("readjustment", 0)).toBe(true);
  });
});

describe("isServiceKey", () => {
  it("accepts only the closed set", () => {
    expect(isServiceKey("readjustment")).toBe(true);
    expect(isServiceKey("doorstep")).toBe(false);
    expect(isServiceKey(null)).toBe(false);
  });
});

describe("parseReadjustmentPolicy", () => {
  it("reads stored integers", () => {
    expect(
      parseReadjustmentPolicy({ readjustment_free_visits: "2", readjustment_free_window_days: "90" }),
    ).toEqual({ freeVisits: 2, freeWindowDays: 90 });
  });

  it("allows zero (no complimentary visit)", () => {
    expect(parseReadjustmentPolicy({ readjustment_free_visits: "0" }).freeVisits).toBe(0);
  });

  it("falls back per key on garbage, negatives, fractions and out-of-range values", () => {
    expect(parseReadjustmentPolicy({})).toEqual(DEFAULT_READJUSTMENT_POLICY);
    expect(
      parseReadjustmentPolicy({ readjustment_free_visits: "abc", readjustment_free_window_days: "-5" }),
    ).toEqual(DEFAULT_READJUSTMENT_POLICY);
    expect(
      parseReadjustmentPolicy({ readjustment_free_visits: "1.5", readjustment_free_window_days: "400" }),
    ).toEqual(DEFAULT_READJUSTMENT_POLICY);
  });
});
