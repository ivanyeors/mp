import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({ db: {} as FakeDb, staff: false }));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => fakeSupabaseAdmin(h.db) }));
vi.mock("@/lib/auth/admin", () => ({
  getAdminContext: async () => (h.staff ? { grantsAll: true, permissions: new Set(["results-edit"]) } : null),
}));

const { GET } = await import("@/app/api/results/addons/route");

const NECK_SUPPORTS = [
  [66, "XS"],
  [61, "S"],
  [62, "M"],
  [63, "L"],
] as const;

beforeEach(() => {
  h.staff = false;
  const item = (id: number, name: string, size: string | null, category = "accessories") => ({
    id,
    name,
    size,
    category,
    subtype: null,
    is_active: true,
    alteration_of_item_id: null,
    primary_media_asset_id: null,
  });
  h.db = {
    items: [
      ...NECK_SUPPORTS.map(([id, size]) => item(id, "Cervical Neck Support", size)),
      item(67, "Cervical Neck Support", null),
      item(41, "Ear Comfort Pad", null),
      item(10, "6D", "M", "filling"),
    ],
    item_prices: [66, 61, 62, 63, 67, 41, 10].map((item_id) => ({ item_id, msrp: 39, currency: "SGD" })),
    media_assets: [],
  };
});

describe("GET /api/results/addons — the Cervical Neck Support is not an Add-on", () => {
  it.each(
    ["XS", "S", "M", "L", "XL"].flatMap((size) => [
      { size, who: "a shopper", staff: false },
      { size, who: "Staff", staff: true },
    ]),
  )("offers $who no neck support at size $size, and the Ear Comfort Pad still", async ({ size, staff }) => {
    h.staff = staff;
    const res = await GET(new Request(`https://x.test/api/results/addons?productType=pillow&size=${size}`));
    const names = ((await res.json()).addons as Array<{ name: string }>).map((a) => a.name);
    expect(names).toEqual(staff ? ["Ear Comfort Pad", "6D (M)"] : ["Ear Comfort Pad"]);
  });
});
