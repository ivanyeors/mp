// PRD-results-vs-orders slice 02: custom-build Orders and Orders needing
// attention, as the Orders list, its filters and the sidebar count show them.
// Ids carry an `e2` segment so they meet no other fixture. All made up.
//
//   MP-20261215-0101  paired build (Mpillow Premium M + Mbolster), paid, confirmed, needs attention
//                     /settings/orders/00000000-0000-4000-80e2-000000000001
//                     its pillow was saved before a Neck support's filling was recorded: "filling not chosen"
//   MP-20261214-0102  Mpillow Basic L, paid, confirmed
//   MP-20261210-0103  Mpillow Premium S, paid, delivered
//   MP-20261216-0104  in-store build waiting for Mark as paid, flagged: not in the sidebar count
//   MP-20261213-0105  stock Order (no Result), paid, processing, needs attention

const id = (n) => `00000000-0000-4000-80e2-${String(n).padStart(12, "0")}`;
const ORDER = { paired: id(1), basic: id(2), delivered: id(3), unpaid: id(4), stock: id(5) };

export default function ordersCustomBuilds({ now }) {
  const at = (hoursAgo) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
  const order = (orderId, n, row) => ({
    id: orderId,
    order_number: `MP-${n}`,
    customer_id: null,
    currency: "SGD",
    subtotal: row.total,
    shipping_amount: 0,
    tax_amount: 0,
    discount_amount: 0,
    payment_method: "stripe",
    needs_attention: false,
    amount_refunded: 0,
    billing_address: null,
    shipping_method_id: null,
    coupon_id: null,
    coupon_code: null,
    notes: null,
    internal_notes: null,
    payment_reference: null,
    tracking_number: null,
    tracking_url: null,
    locale: "en-US",
    ...row,
  });
  const address = (recipient) => ({
    recipient,
    line1: "8 Sample Grove #02-04",
    city: "Singapore",
    postal_code: "119999",
    country: "SG",
  });
  const result = (n, orderId, row) => ({
    id: id(100 + n),
    data: { name: row.name },
    is_final: true,
    source: "online_purchase",
    status: "captured",
    order_id: orderId,
    product_type: "pillow",
    paired_build_id: null,
    created_at: at(24 * 3),
    updated_at: at(24 * 2),
    ...row,
  });

  return {
    tables: {
      orders: [
        order(ORDER.paired, "20261215-0101", {
          email: "nadia.lim@example.com",
          shipping_address: address("Nadia Lim"),
          status: "confirmed",
          total: 418,
          paid_at: at(30),
          needs_attention: true,
          created_at: at(31),
          updated_at: at(30),
        }),
        order(ORDER.basic, "20261214-0102", {
          email: "ravi.k@example.com",
          shipping_address: address("Ravi Kumar"),
          status: "confirmed",
          total: 189,
          paid_at: at(50),
          created_at: at(51),
          updated_at: at(50),
        }),
        order(ORDER.delivered, "20261210-0103", {
          email: "hui.min@example.com",
          shipping_address: address("Tan Hui Min"),
          status: "delivered",
          delivered_at: at(24 * 4),
          total: 239,
          paid_at: at(24 * 7),
          created_at: at(24 * 7),
          updated_at: at(24 * 5),
        }),
        order(ORDER.unpaid, "20261216-0104", {
          email: "owen.teo@example.com",
          shipping_address: address("Owen Teo"),
          status: "pending",
          payment_method: "in_person",
          total: 239,
          paid_at: null,
          needs_attention: true,
          created_at: at(5),
          updated_at: at(5),
        }),
        order(ORDER.stock, "20261213-0105", {
          email: "grace.ong@example.com",
          shipping_address: address("Grace Ong"),
          status: "processing",
          total: 59,
          paid_at: at(70),
          needs_attention: true,
          created_at: at(71),
          updated_at: at(70),
        }),
      ],
      order_items: [
        {
          id: id(201),
          order_id: ORDER.paired,
          kind: "goods",
          variant_id: null,
          sku: "RESULT-M-premium",
          product_title: "Custom Mpillow M premium",
          variant_title: "M · premium tier",
          quantity: 1,
          returned_quantity: 0,
          unit_price: 320,
          total_price: 320,
          unit_cost: 90,
          total_cost: 90,
          created_at: at(31),
          customization_snapshot: {
            result_id: id(101),
            product_type: "pillow",
            assigned_size: "M",
            assigned_tier: "premium",
            assigned_length: null,
            filling_template_id: 514,
            filling_template_name: "Type-8a",
            filling_placements: [
              { section: "left", sub_section: "middle", slot: 1, item_id: 68 },
              { section: "center", sub_section: "middle", slot: 1, item_id: 67 },
              { section: "center", sub_section: "back", slot: 1, item_id: 62 },
              { section: "right", sub_section: "middle", slot: 1, item_id: 68 },
            ],
            preference_lines: [],
            addon_lines: [],
            build_lines: [
              { item_id: 62, quantity: 1, role: "filling", category: "filling", name: "Cervical Neck Support" },
              { item_id: 67, quantity: 1, role: "filling", category: "filling", name: "6D (S)" },
              { item_id: 68, quantity: 2, role: "filling", category: "filling", name: "6D (M)" },
              { item_id: 62, quantity: 1, role: "addon", name: "Cervical Neck Support" },
            ],
            pricing: { goods: 320, services: 0, subtotal: 320, discount: 0, shipping: 0, tax: 0, total: 320 },
          },
        },
      ],
      mp_config_responses: [
        result(1, ORDER.paired, {
          name: "Nadia Lim",
          paired_build_id: id(101),
          assigned_size: "M",
          assigned_tier: "premium",
        }),
        result(2, ORDER.paired, {
          name: "Nadia Lim",
          product_type: "bolster",
          paired_build_id: id(101),
          assigned_length: "medium",
        }),
        result(3, ORDER.basic, { name: "Ravi Kumar", assigned_size: "L", assigned_tier: "basic" }),
        result(4, ORDER.delivered, { name: "Tan Hui Min", assigned_size: "S", assigned_tier: "premium" }),
        result(5, ORDER.unpaid, {
          name: "Owen Teo",
          source: "staff_assisted",
          status: "awaiting_payment",
          assigned_size: "M",
          assigned_tier: "premium",
        }),
      ],
    },
  };
}
