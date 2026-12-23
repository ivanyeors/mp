import { beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { loadCustomerPillow } from "../load";
import { loadOwnPillow } from "../own";

const CUSTOMER = "aaaaaaaa-0000-4000-8000-000000000001";
let db: FakeDb;
const admin = () => fakeSupabaseAdmin(db) as unknown as SupabaseClient;

const fitting = {
  id: "f-1",
  fittedAt: "2025-06-01T02:00:00.000Z",
  recommendedSize: "L",
  configurationType: "T12",
  profileSide: "L-LN",
};

const cell = (templateId: number, slot: number, itemId: number) => ({
  template_id: templateId,
  section: "center",
  sub_section: "middle",
  slot,
  item_id: itemId,
  row_index: null,
  insert_order: null,
  offset_x_mm: null,
  offset_y_mm: null,
});

const resultId = (id: string) => `00000000-0000-4000-8000-00000000${id}`;

function buyHere(id: string, paidAt: string, over: Record<string, unknown> = {}) {
  db.orders.push({ id: `o-${id}`, order_number: `MP-${id}`, customer_id: CUSTOMER });
  db.customer_purchase_lines.push({
    customer_id: CUSTOMER,
    order_id: `o-${id}`,
    order_item_id: `i-${id}`,
    paid_at: paidAt,
    product_type: "pillow",
    tier: "premium",
    size: "M",
  });
  db.order_items.push({
    id: `i-${id}`,
    order_id: `o-${id}`,
    quantity: 1,
    returned_quantity: 0,
    customization_snapshot: {
      result_id: resultId(id),
      product_type: "pillow",
      assigned_size: "M",
      assigned_tier: "premium",
      filling_template_id: 57,
      filling_template_name: "Type-12 (as built)",
      filling_placements: [{ section: "left", sub_section: "front", slot: 1, item_id: 69, row_index: null, insert_order: 1 }],
      build_lines: [],
      cogs: 92,
    },
    ...over,
  });
}

beforeEach(() => {
  db = {
    customers: [{ id: CUSTOMER, email: "jamie@example.test" }],
    bom_templates: [{ id: 57, name: "Type-12", key: "L", kind: "pillow", role: "filling", is_active: true }],
    bom_template_keys: [
      { template_id: 57, key: "L" },
      { template_id: 57, key: "XL" },
    ],
    filling_template_placements: [cell(57, 1, 67), cell(57, 2, 68)],
    items: [
      { id: 67, name: "6D S", subtype: "6D", size: "S", category: "filling", cost_price: 4.2 },
      { id: 68, name: "6D M", subtype: "6D", size: "M", category: "filling", cost_price: 5.1 },
      { id: 69, name: "3D S", subtype: "3D", size: "S", category: "filling", cost_price: 3.3 },
    ],
    mp_staff: [{ id: "p-sophie", name: "Sophie" }],
    customer_pillows: [],
    customer_purchase_lines: [],
    order_items: [],
    orders: [],
    migrated_customers: [],
    customer_sleepers: [{ id: "s-robin", customer_id: CUSTOMER, name: "Robin", created_at: "2026-11-10T04:00:00.000Z" }],
    order_item_sleepers: [],
  };
});

describe("a pillow bought here", () => {
  it("is not theirs when they said it was for someone else: the one before it stays on record", async () => {
    buyHere("1001", "2026-10-20T04:00:00.000Z");
    buyHere("1002", "2026-11-10T04:00:00.000Z");
    db.order_item_sleepers.push(
      { order_item_id: "i-1001", unit: 1, sleeper_id: null, removed_at: null },
      { order_item_id: "i-1002", unit: 1, sleeper_id: "s-robin", removed_at: null },
    );
    const own = await loadOwnPillow(admin(), CUSTOMER, []);
    expect(own?.orderNumber).toBe("MP-1001");
  });

  it("a snapshot whose Result id is not a uuid is still theirs, and the read still works", async () => {
    buyHere("1001", "2026-10-20T04:00:00.000Z", {
      customization_snapshot: { result_id: "not-a-uuid", product_type: "pillow", filling_placements: [] },
    });
    const read = await loadCustomerPillow(admin(), CUSTOMER, [], "staff");
    expect(read.ok && read.pillows[0].ownership).toBe("bought_here");
  });

  it("bought only for someone else says nothing about a pillow of their own", async () => {
    buyHere("1002", "2026-11-10T04:00:00.000Z");
    db.mp_config_responses = [{ id: resultId("1002"), data: { pillowFor: "other" } }];
    const read = await loadCustomerPillow(admin(), CUSTOMER, [], "staff");
    expect(read.ok && read.pillows[0]).toMatchObject({ source: "none", ownership: null, onProfile: false });
  });

  it("is drawn as its line froze it, by the name it had, for the order it was built for", async () => {
    buyHere("1001", "2026-10-20T04:00:00.000Z");
    const own = await loadOwnPillow(admin(), CUSTOMER, []);
    expect(own).toEqual({
      source: "order",
      size: "M",
      name: "Type-12 (as built)",
      orderNumber: "MP-1001",
      date: "2026-10-20T04:00:00.000Z",
      readjusted: false,
      placements: [
        { section: "left", sub_section: "front", slot: 1, item_id: 69, row_index: null, insert_order: 1, offset_x_mm: null, offset_y_mm: null },
      ],
      items: [{ id: 69, name: "3D S", subtype: "3D", size: "S", category: "filling" }],
      colorOverrides: [],
      dimensionOverrides: expect.anything(),
    });
  });

  it("wins over the fitting, on the Customer page too", async () => {
    buyHere("1001", "2026-10-20T04:00:00.000Z");
    const read = await loadCustomerPillow(admin(), CUSTOMER, [fitting], "staff");
    expect(read.ok && read.pillows[0]).toMatchObject({
      source: "order",
      template: { id: 57, name: "Type-12 (as built)", keys: ["L", "XL"] },
      order: { orderNumber: "MP-1001", size: "M", templateName: "Type-12 (as built)" },
      fitting: { id: "f-1" },
      ownership: "bought_here",
      onProfile: true,
    });
  });

  it("is not theirs once returned, and the fitting alone shows nothing on the Profile", async () => {
    buyHere("1001", "2026-10-20T04:00:00.000Z", { returned_quantity: 1 });
    expect(await loadOwnPillow(admin(), CUSTOMER, [fitting])).toBeNull();
    const read = await loadCustomerPillow(admin(), CUSTOMER, [fitting], "staff");
    expect(read.ok && read.pillows[0]).toMatchObject({ source: "fitting", ownership: null, onProfile: false });
  });
});

describe("a customer from before this platform", () => {
  it("sees the fitting's pillow when they have a Shopify order", async () => {
    db.migrated_customers.push({ customer_id: CUSTOMER, shopify_orders_count: 2 });
    expect(await loadOwnPillow(admin(), CUSTOMER, [fitting])).toMatchObject({
      source: "fitting",
      size: "L",
      name: "Type-12",
      orderNumber: null,
      date: "2025-06-01T02:00:00.000Z",
      placements: [{ item_id: 67 }, { item_id: 68 }],
    });
  });

  it("sees nothing with a fitting and no Shopify order, or Shopify orders and no fitting", async () => {
    db.migrated_customers.push({ customer_id: CUSTOMER, shopify_orders_count: 0 });
    expect(await loadOwnPillow(admin(), CUSTOMER, [fitting])).toBeNull();
    db.migrated_customers = [{ customer_id: CUSTOMER, shopify_orders_count: 3 }];
    expect(await loadOwnPillow(admin(), CUSTOMER, [])).toBeNull();
  });
});

describe("a Staff link", () => {
  beforeEach(() => {
    db.customer_pillows.push({
      customer_id: CUSTOMER,
      pillow_size: "XL",
      filling_template_id: 57,
      linked_by_profile_id: "p-sophie",
      linked_at: "2026-11-01T00:00:00.000Z",
    });
  });

  it("shows on their Profile, without who linked it or anything else Staff see", async () => {
    const own = await loadOwnPillow(admin(), CUSTOMER, [fitting]);
    expect(own).toMatchObject({ source: "linked", size: "XL", name: "Type-12", date: null, orderNumber: null });
    expect(Object.keys(own ?? {}).sort()).toEqual(
      ["colorOverrides", "date", "dimensionOverrides", "items", "name", "orderNumber", "placements", "readjusted", "size", "source"].sort(),
    );
    expect(JSON.stringify(own)).not.toMatch(/Sophie|T12|L-LN|cost_price/);
  });

  it("still wins over a pillow bought after it, which the Customer page names", async () => {
    buyHere("1002", "2026-11-03T00:00:00.000Z");
    const read = await loadCustomerPillow(admin(), CUSTOMER, [fitting], "staff");
    expect(read.ok && read.pillows[0]).toMatchObject({
      source: "linked",
      size: "XL",
      order: { orderNumber: "MP-1002", paidAt: "2026-11-03T00:00:00.000Z" },
      ownership: "bought_here",
    });
  });

  it("of a size alone draws nothing, so the Profile shows nothing", async () => {
    db.customer_pillows[0].filling_template_id = null;
    expect(await loadOwnPillow(admin(), CUSTOMER, [fitting])).toBeNull();
  });
});

describe("a Re-adjustment (ADR 0042 l)", () => {
  const mix = [
    { section: "center", sub_section: "middle", slot: 1, item_id: 67, row_index: null, insert_order: null, offset_x_mm: null, offset_y_mm: null },
    { section: "left", sub_section: "front", slot: 1, item_id: 69, row_index: 0, insert_order: 1, offset_x_mm: null, offset_y_mm: null },
    { section: "left", sub_section: "front", slot: 2, item_id: 69, row_index: 1, insert_order: 2, offset_x_mm: null, offset_y_mm: null },
  ];
  beforeEach(() => {
    db.customer_pillows.push({
      customer_id: CUSTOMER,
      pillow_size: "L",
      filling_template_id: 57,
      filling_placements: mix,
      linked_by_profile_id: "p-sophie",
      linked_at: "2026-11-06T03:00:00.000Z",
    });
  });

  it("is drawn from the mix Staff left in the pillow, naming the template it came from", async () => {
    const read = await loadCustomerPillow(admin(), CUSTOMER, [fitting], "staff");
    expect(read.ok && read.pillows[0]).toMatchObject({
      source: "linked",
      size: "L",
      template: { id: 57, name: "Type-12" },
      link: { linkedAt: "2026-11-06T03:00:00.000Z", linkedBy: "Sophie", readjusted: true },
      placements: mix,
      ownership: "linked",
      onProfile: true,
    });
    expect(read.ok && read.pillows[0].items.map((i) => i.id).sort()).toEqual([67, 69]);
  });

  it("wins over a pillow bought before it, and the template as it is now", async () => {
    buyHere("1001", "2026-10-20T04:00:00.000Z");
    const read = await loadCustomerPillow(admin(), CUSTOMER, [fitting], "staff");
    expect(read.ok && read.pillows[0].placements).toEqual(mix);
  });

  it("shows on their Profile as re-adjusted, on the day it was", async () => {
    const own = await loadOwnPillow(admin(), CUSTOMER, [fitting]);
    expect(own).toMatchObject({
      source: "linked",
      size: "L",
      name: "Type-12",
      date: "2026-11-06T03:00:00.000Z",
      readjusted: true,
      placements: mix,
    });
    expect(JSON.stringify(own)).not.toMatch(/Sophie|T12|L-LN|cost_price/);
  });

  it("a plain link is not one", async () => {
    db.customer_pillows[0].filling_placements = null;
    const read = await loadCustomerPillow(admin(), CUSTOMER, [fitting], "staff");
    expect(read.ok && read.pillows[0]).toMatchObject({ link: { readjusted: false }, placements: [{ item_id: 67 }, { item_id: 68 }] });
  });
});

describe("the filling of a neck support nobody answered for this customer", () => {
  const NECK = 90;
  const necks = (rows: { item_id: number; made_of_item_id?: number | null; suggested_made_of_item_id?: number | null }[]) =>
    rows.filter((r) => r.item_id === NECK).map((r) => [r.made_of_item_id ?? null, r.suggested_made_of_item_id ?? null]);
  const link = (filling_placements: unknown = null) =>
    db.customer_pillows.push({
      customer_id: CUSTOMER,
      sleeper_id: null,
      pillow_size: "L",
      filling_template_id: 57,
      filling_placements,
      linked_by_user_id: null,
      linked_by_profile_id: null,
      linked_at: "2026-10-05T02:00:00.000Z",
    });
  const staffView = async () => {
    const read = await loadCustomerPillow(admin(), CUSTOMER, [fitting], "staff");
    if (!read.ok) throw new Error(read.error);
    return read.pillows[0];
  };

  beforeEach(() => {
    db.items.push({ id: NECK, name: "Cervical Neck Support", subtype: null, size: "M", category: "accessories", cost_price: null });
    db.items.push({ id: 60, name: "6D+", subtype: null, size: "S", category: "filling", cost_price: null });
    db.filling_template_placements.push({ ...cell(57, 3, NECK), made_of_item_id: 60 });
    buyHere("0001", "2026-09-01T02:00:00.000Z", { customization_snapshot: null });
  });

  it("a linked recipe only suggests it to Staff, and tells the customer nothing", async () => {
    link();
    const pillow = await staffView();
    expect(necks(pillow.placements)).toEqual([[null, 60]]);
    expect(pillow.items.map((i) => i.id)).toContain(60);

    const own = await loadOwnPillow(admin(), CUSTOMER, [fitting]);
    expect(necks(own!.placements)).toEqual([[null, null]]);
    expect(JSON.stringify(own)).not.toContain("suggested");
    expect(own!.items.map((i) => i.id)).not.toContain(60);
  });

  it("a fitting's recipe only suggests it too", async () => {
    db.order_items = [];
    db.customer_purchase_lines = [];
    const pillow = await staffView();
    expect(pillow.source).toBe("fitting");
    expect(necks(pillow.placements)).toEqual([[null, 60]]);
  });

  it("a re-adjusted pillow keeps the one Staff chose", async () => {
    link([{ section: "center", sub_section: "middle", slot: 1, item_id: NECK, made_of_item_id: 67 }]);
    expect(necks((await staffView()).placements)).toEqual([[67, null]]);
    expect(necks((await loadOwnPillow(admin(), CUSTOMER, [fitting]))!.placements)).toEqual([[67, null]]);
  });
});
