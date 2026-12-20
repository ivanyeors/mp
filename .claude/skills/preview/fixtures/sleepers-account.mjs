// Who is this for? on the signed-in preview user Jamie's account (PRD-sleepers 04).
//
// MP-20495, paid four days ago, holds a line of two M Premium Mpillows and one
// Mbolster:
//  - pillow unit 1: Jamie saved it as Mum's (answered_by customer), so the order
//    page says "For Mum" and the Profile draws it on Mum's card;
//  - pillow unit 2: nobody has answered, so the order page asks;
//  - the bolster: Staff named it Dad's, so it opens filled in and still needs
//    Jamie's Save, and the Profile lists it on Dad's card.
// With MP-20488 (customer-pillows.mjs), also unanswered, /account and
// /account/orders say 2 pillows and 1 bolster still need a name.
//
// Points (PRD-sleepers 05): Mum's unit was paid 10 points when Jamie saved it,
// so it offers nothing more; pillow unit 2 and the bolster show "Earn 10
// points". save_customer_answer below stands in for the SQL of
// 20261215120000_points_pillow_named.sql, so a Save in the preview pays once.
//
//   preview shoot /account /account/orders /account/orders/MP-20495
//
// Made-up names and orders; the Items are the catalog's (fixtures/analytics.mjs).

import { isAccountHome } from "./account-home.mjs";

const JAMIE = "cust-preview-owner";
const TYPE_8A = 514;
const ORDER = "00000000-0000-4000-8000-00000000b495";
const PILLOWS = `${ORDER}-pillows`;
const BOLSTER = `${ORDER}-bolster`;
const MUM = "00000000-0000-4000-8000-0000005e0001";
const DAD = "00000000-0000-4000-8000-0000005e0002";
const NAMED_ENTRY = "00000000-0000-4000-8000-0000005e00a1";

const placement = (section, subSection, itemId, order) => ({
  section,
  sub_section: subSection,
  slot: 1,
  item_id: itemId,
  row_index: null,
  insert_order: order,
  offset_x_mm: null,
  offset_y_mm: null,
});

export default function sleepersAccount({ scenario, now }) {
  if (scenario === "pillow-from-shopify" || scenario === "pillow-not-bought" || isAccountHome(scenario)) return {};
  const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const paid = ago(4);
  const line = (over) => ({
    order_id: ORDER,
    kind: "goods",
    variant_id: null,
    returned_quantity: 0,
    created_at: paid,
    ...over,
  });
  return {
    tables: {
      orders: [
        {
          id: ORDER,
          order_number: "MP-20495",
          customer_id: JAMIE,
          email: "owner@preview.local",
          status: "delivered",
          currency: "SGD",
          subtotal: 1260,
          discount_amount: 0,
          shipping_amount: 0,
          tax_amount: 0,
          total: 1260,
          amount_captured: 1260,
          amount_refunded: 0,
          points_spent: 0,
          payment_method: "stripe",
          paid_at: paid,
          delivered_at: ago(1),
          created_at: paid,
          updated_at: ago(1),
        },
      ],
      order_items: [
        line({
          id: PILLOWS,
          sku: "RESULT-M-premium",
          product_title: "Custom Mpillow M premium",
          variant_title: "M · premium tier",
          quantity: 2,
          unit_price: 520,
          total_price: 1040,
          unit_cost: 96,
          total_cost: 192,
          customization_snapshot: {
            result_id: "res-preview-jamie-family",
            product_type: "pillow",
            assigned_size: "M",
            assigned_tier: "premium",
            assigned_length: null,
            filling_template_id: TYPE_8A,
            filling_template_name: "Type-8a",
            filling_placements: [
              placement("left", "middle", 67, 1),
              placement("center", "middle", 68, 1),
              placement("center", "back", 69, 2),
              placement("right", "middle", 67, 1),
            ],
            preference_lines: [],
            addon_lines: [],
            build_lines: [],
            cogs: 96,
            pricing: { goods: 520, services: 0, subtotal: 520 },
          },
        }),
        line({
          id: BOLSTER,
          sku: "RESULT-BOLSTER",
          product_title: "Custom Mbolster",
          variant_title: "Standard length",
          quantity: 1,
          unit_price: 220,
          total_price: 220,
          unit_cost: 40,
          total_cost: 40,
          customization_snapshot: {
            result_id: "res-preview-jamie-bolster",
            product_type: "bolster",
            assigned_size: null,
            assigned_tier: null,
            assigned_length: "standard",
            preference_lines: [],
            addon_lines: [],
            build_lines: [],
            cogs: 40,
            pricing: { goods: 220, services: 0, subtotal: 220 },
          },
        }),
      ],
      customer_sleepers: [
        { id: MUM, customer_id: JAMIE, name: "Mum", created_by: "customer", created_at: ago(3) },
        { id: DAD, customer_id: JAMIE, name: "Dad", created_by: "staff", created_at: ago(2) },
      ],
      order_item_sleepers: [
        {
          order_item_id: PILLOWS,
          unit: 1,
          sleeper_id: MUM,
          answered_by: "customer",
          answered_at: ago(3),
          removed_at: null,
          points_ledger_id: NAMED_ENTRY,
        },
        { order_item_id: BOLSTER, unit: 1, sleeper_id: DAD, answered_by: "staff", answered_at: ago(2), removed_at: null, points_ledger_id: null },
      ],
      // `--scenario points-none` (points.mjs): Jamie holds no points at all.
      points_ledger: scenario === "points-none" ? [] : [
        {
          id: NAMED_ENTRY,
          customer_id: JAMIE,
          kind: "pillow_named",
          points: 10,
          order_id: ORDER,
          refund_id: null,
          note: "Order MP-20495, unit 1",
          created_by_profile_id: null,
          milestone: null,
          created_at: ago(3),
        },
      ],
    },
    rpc: {
      save_customer_answer: async ({ p_customer_id, p_order_item_id, p_unit, p_sleeper_id }, { tables, rows }) => {
        const unit = Number(p_unit);
        const lines = await rows("customer_purchase_lines");
        const line = lines.find((l) => l.order_item_id === p_order_item_id && l.customer_id === p_customer_id);
        const item = (tables.order_items ?? []).find((i) => i.id === p_order_item_id);
        const held = item ? Number(item.quantity) - Number(item.returned_quantity ?? 0) : 0;
        if (!line || !["pillow", "bolster"].includes(line.product_type) || unit < 1 || unit > held) {
          throw new Error("not a pillow or bolster this Customer holds");
        }
        tables.order_item_sleepers ??= [];
        const at = new Date().toISOString();
        let row = tables.order_item_sleepers.find((a) => a.order_item_id === p_order_item_id && Number(a.unit) === unit);
        if (!row) {
          row = { order_item_id: p_order_item_id, unit, points_ledger_id: null };
          tables.order_item_sleepers.push(row);
        }
        Object.assign(row, { sleeper_id: p_sleeper_id ?? null, answered_by: "customer", answered_at: at, removed_at: null });
        if (row.points_ledger_id) return 0;
        const order = (tables.orders ?? []).find((o) => o.id === item.order_id);
        const setting = (k) => (tables.site_settings ?? []).find((r) => r.key === k)?.value?.trim();
        const amount = /^\d{1,6}$/.test(setting("points_name_pillow") ?? "") ? Number(setting("points_name_pillow")) : 10;
        if (setting("points_enabled") !== "true" || amount <= 0 || order?.self_purchase_partner_id) return 0;
        const id = `pts-named-${p_order_item_id}-${unit}`;
        tables.points_ledger ??= [];
        tables.points_ledger.push({
          id,
          customer_id: p_customer_id,
          kind: "pillow_named",
          points: amount,
          order_id: order?.id ?? null,
          refund_id: null,
          note: `Order ${order?.order_number}${Number(item.quantity) > 1 ? `, unit ${unit}` : ""}`,
          created_by_profile_id: null,
          milestone: null,
          created_at: at,
        });
        row.points_ledger_id = id;
        return amount;
      },
    },
  };
}
