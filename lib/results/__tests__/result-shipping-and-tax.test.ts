import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ecommerce/tax", async (orig) => {
  const real = await orig<typeof import("@/lib/ecommerce/tax")>();
  return { ...real, resolveTaxRuleForRegion: async () => real.SG_GST_RULE };
});

const { resultShippingAndTax } = await import("@/lib/results/shipping");
const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");

const admin = fakeSupabaseAdmin({
  shipping_methods: [{ id: "m1", slug: "standard", base_rate: 8, free_above: null, rate_source: "flat", is_active: true }],
}) as never;
const amounts = { goods: 400, services: 0, discount: 0, freeShipping: false };
const studio = { recipient: "Ada", line1: "1 Studio Rd", country: "SG", collect_location: { id: "s", name: "Studio" } };

describe("one rule for a Result's shipping and tax", () => {
  it("a shipped Result: shipping charged and taxed", async () => {
    const row = { id: "r", paired_build_id: null, shipping_method: "standard", shipping_address: { country: "SG" }, shipping_rate: null };
    expect(await resultShippingAndTax(admin, row, amounts)).toEqual({ shippingAmount: 8, taxAmount: 36 });
  });

  it("a Self-collect Result with no shipping method: no shipping, still taxed", async () => {
    const row = { id: "r", paired_build_id: null, shipping_method: null, shipping_address: studio, shipping_rate: null };
    expect(await resultShippingAndTax(admin, row, amounts)).toEqual({ shippingAmount: 0, taxAmount: 36 });
  });

  it("a Result with no shipping chosen yet: nothing", async () => {
    const row = { id: "r", paired_build_id: null, shipping_method: null, shipping_address: null, shipping_rate: null };
    expect(await resultShippingAndTax(admin, row, amounts)).toEqual({ shippingAmount: 0, taxAmount: 0 });
  });

  it.each(["lib/results/assigned-build.ts", "app/api/results/[id]/route.ts", "app/api/results/[id]/assign/route.ts"])(
    "%s prices shipping and tax through the shared rule, not its own",
    (path) => {
      const src = readFileSync(path, "utf8");
      expect(src).toContain("resultShippingAndTax(");
      expect(src).not.toMatch(/computeTax\(|resolveTaxRuleForRegion\(/);
    },
  );
});
