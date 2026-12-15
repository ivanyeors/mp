import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import type { PillowFittingAnswers } from "../load";

export const CUSTOMER = "aaaaaaaa-0000-4000-8000-000000000001";
export const resultId = (id: string) => `00000000-0000-4000-8000-00000000${id}`;

export const fitting: PillowFittingAnswers = {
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

export function baseDb(): FakeDb {
  return {
    customers: [{ id: CUSTOMER, email: "jamie@example.test" }],
    bom_templates: [
      { id: 57, name: "Type-12", key: "L", kind: "pillow", role: "filling", is_active: true },
      { id: 74, name: "Type-8a", key: "S", kind: "pillow", role: "filling", is_active: true },
    ],
    bom_template_keys: [
      { template_id: 57, key: "L" },
      { template_id: 57, key: "XL" },
      { template_id: 74, key: "S" },
    ],
    filling_template_placements: [cell(57, 1, 67), cell(57, 2, 68), cell(74, 1, 69)],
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
    mp_config_responses: [],
    customer_sleepers: [],
    order_item_sleepers: [],
    customer_fittings: [],
  };
}

export function buyHere(db: FakeDb, id: string, paidAt: string, over: Record<string, unknown> = {}) {
  db.orders!.push({ id: `o-${id}`, order_number: `MP-${id}`, customer_id: CUSTOMER });
  db.customer_purchase_lines!.push({
    customer_id: CUSTOMER,
    order_id: `o-${id}`,
    order_item_id: `i-${id}`,
    paid_at: paidAt,
    product_type: "pillow",
    tier: "premium",
    size: "M",
  });
  db.order_items!.push({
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

export function link(db: FakeDb, over: Record<string, unknown> = {}) {
  db.customer_pillows!.push({
    customer_id: CUSTOMER,
    pillow_size: "XL",
    filling_template_id: 57,
    filling_placements: null,
    linked_by_profile_id: "p-sophie",
    linked_by_user_id: null,
    linked_at: "2026-11-01T00:00:00.000Z",
    ...over,
  });
}

export type ParityScenario = {
  name: string;
  db: () => FakeDb;
  fittings: PillowFittingAnswers[];
  backfill?: (db: FakeDb) => void;
};

export const PARITY_SCENARIOS: ParityScenario[] = [
  { name: "nothing on record", db: baseDb, fittings: [] },
  { name: "a fitting alone", db: baseDb, fittings: [fitting] },
  {
    name: "a fitting and a Shopify order",
    db: () => {
      const db = baseDb();
      db.migrated_customers!.push({ customer_id: CUSTOMER, shopify_orders_count: 2 });
      return db;
    },
    fittings: [fitting],
  },
  {
    name: "two pillows bought, the latest drawn",
    db: () => {
      const db = baseDb();
      buyHere(db, "1001", "2026-10-20T04:00:00.000Z");
      buyHere(db, "1002", "2026-11-10T04:00:00.000Z", { customization_snapshot: { result_id: resultId("1002"), product_type: "pillow", filling_template_id: 74, filling_placements: [] } });
      return db;
    },
    fittings: [fitting],
  },
  {
    name: "a line of two, one returned",
    db: () => {
      const db = baseDb();
      buyHere(db, "1001", "2026-10-20T04:00:00.000Z", { quantity: 2, returned_quantity: 1 });
      return db;
    },
    fittings: [],
  },
  {
    name: "a returned pillow and a fitting",
    db: () => {
      const db = baseDb();
      buyHere(db, "1001", "2026-10-20T04:00:00.000Z", { returned_quantity: 1 });
      return db;
    },
    fittings: [fitting],
  },
  {
    name: "a Staff link over a pillow bought after it",
    db: () => {
      const db = baseDb();
      link(db);
      buyHere(db, "1002", "2026-11-03T00:00:00.000Z");
      return db;
    },
    fittings: [fitting],
  },
  {
    name: "a Re-adjustment",
    db: () => {
      const db = baseDb();
      link(db, {
        pillow_size: "L",
        filling_placements: [
          { section: "center", sub_section: "middle", slot: 1, item_id: 67, row_index: null, insert_order: null, offset_x_mm: null, offset_y_mm: null },
        ],
        linked_at: "2026-11-06T03:00:00.000Z",
      });
      return db;
    },
    fittings: [fitting],
  },
  {
    name: "a link of a size alone",
    db: () => {
      const db = baseDb();
      link(db, { filling_template_id: null });
      return db;
    },
    fittings: [],
  },
  {
    name: "a pillow for me and a later one for someone else",
    db: () => {
      const db = baseDb();
      buyHere(db, "1001", "2026-10-20T04:00:00.000Z");
      buyHere(db, "1002", "2026-11-10T04:00:00.000Z");
      db.mp_config_responses!.push(
        { id: resultId("1001"), data: { name: "Jamie", pillowFor: "self" } },
        { id: resultId("1002"), data: { name: "Robin", pillowFor: "other" } },
      );
      return db;
    },
    backfill: (db) => {
      db.customer_sleepers!.push({ id: "s-robin", customer_id: CUSTOMER, name: "Robin", created_by: "customer", created_at: "2026-12-15T00:00:00.000Z" });
      db.order_item_sleepers!.push(
        { order_item_id: "i-1001", unit: 1, sleeper_id: null, answered_by: "result", answered_at: "2026-12-15T00:00:00.000Z", removed_at: null },
        { order_item_id: "i-1002", unit: 1, sleeper_id: "s-robin", answered_by: "result", answered_at: "2026-12-15T00:00:00.000Z", removed_at: null },
      );
    },
    fittings: [fitting],
  },
  {
    name: "a pillow for someone else with no answer row",
    db: () => {
      const db = baseDb();
      buyHere(db, "1001", "2026-10-20T04:00:00.000Z");
      buyHere(db, "1002", "2026-11-10T04:00:00.000Z");
      db.mp_config_responses!.push({ id: resultId("1002"), data: { name: "", pillowFor: "other" } });
      return db;
    },
    fittings: [fitting],
  },
  {
    name: "a Result id that is not a uuid",
    db: () => {
      const db = baseDb();
      buyHere(db, "1001", "2026-10-20T04:00:00.000Z", {
        customization_snapshot: { result_id: "not-a-uuid", product_type: "pillow", filling_placements: [] },
      });
      return db;
    },
    fittings: [],
  },
];
