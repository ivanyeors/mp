import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/locations", () => ({ getLocations: async () => [] }));
vi.mock("@/lib/ecommerce/sold-on-its-own", () => ({ itemsNotSoldAlone: async () => new Set<number>() }));
vi.mock("@/lib/pricing/service-prices", () => ({
  SERVICE_KEYS: [],
  SERVICE_LABELS: {},
  loadServicePrices: async () => ({}),
}));

const { loadStaffOrderOptions } = await import("@/lib/staff-orders/options");

type Answer = { data: unknown; error: { message: string } | null };

function adminAnswering(answers: Record<string, Answer>) {
  const query = (answer: Answer) => {
    const chain: Record<string, unknown> = {
      then: (res: (v: Answer) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(answer).then(res, rej),
    };
    for (const step of ["select", "eq", "neq", "in", "order"]) chain[step] = () => chain;
    return chain;
  };
  return { from: (table: string) => query(answers[table] ?? { data: [], error: null }) } as never;
}

const HOME = {
  id: "a-home",
  label: "Home",
  recipient: "Mei Tan",
  line1: "1 Home Road",
  line2: null,
  city: "Singapore",
  state: null,
  postal_code: "111111",
  country: "SG",
  phone: null,
  is_default: true,
};

describe("loadStaffOrderOptions, the customer's saved addresses", () => {
  it("lists them when they are read", async () => {
    const options = await loadStaffOrderOptions(adminAnswering({ customer_addresses: { data: [HOME], error: null } }), "c-mei");
    expect(options.addresses).toEqual([HOME]);
  });

  it("fails when they could not be read, and never answers that the customer has none", async () => {
    const admin = adminAnswering({ customer_addresses: { data: null, error: { message: "connection reset" } } });
    await expect(loadStaffOrderOptions(admin, "c-mei")).rejects.toThrow("connection reset");
  });
});
