// Orders that show each shape of the order page's journey tree. Every name,
// figure and address is made up.
//
// - MP3001: paid, then cancelled before it was made (branch off Confirmed).
// - MP3002: a Self-collect order, paid and waiting (no Shipped stage).
// - MP3003: delivered, then fully refunded (branch off Delivered).
// - MP3004: paid, then partially refunded (branch that does not end it).

export const JOURNEY_ORDERS = {
  cancelled: "0f0f0f0f-0000-4000-8000-000000003001",
  selfCollect: "0f0f0f0f-0000-4000-8000-000000003002",
  refunded: "0f0f0f0f-0000-4000-8000-000000003003",
  partial: "0f0f0f0f-0000-4000-8000-000000003004",
};

export default function orderJourney({ now }) {
  const day = 86400e3;
  const t = (daysAgo) => new Date(now.getTime() - daysAgo * day).toISOString();
  const address = { name: "Lim Wei Jie", line1: "8 Sample Avenue", city: "Singapore", postal_code: "000000", country: "SG" };

  const base = {
    currency: "SGD",
    tax_amount: 0,
    points_spent: 0,
    shipping_address: address,
    billing_address: null,
    customer_id: null,
    coupon_id: null,
    coupon_code: null,
    notes: null,
    internal_notes: null,
    payment_method: "stripe",
    amount_refunded: 0,
    needs_attention: false,
    locale: "en-US",
    phone: null,
    subtotal: 180,
    discount_amount: 0,
    shipping_amount: 0,
    total: 180,
    amount_captured: 180,
    shipped_at: null,
    delivered_at: null,
  };

  const orders = [
    { ...base, id: JOURNEY_ORDERS.cancelled, order_number: "MP3001", email: "wei.jie@example.com", status: "cancelled", payment_reference: "pi_preview_j1", paid_at: t(6), created_at: t(6), updated_at: t(5) },
    {
      ...base,
      id: JOURNEY_ORDERS.selfCollect,
      order_number: "MP3002",
      email: "siti.a@example.com",
      status: "confirmed",
      shipping_address: { ...address, name: "Siti Aminah", collect_location: { id: "00000000-0000-4000-8000-0000000a0006", name: "Mpillow Studio" } },
      payment_reference: "pi_preview_j2",
      paid_at: t(1),
      created_at: t(1),
      updated_at: t(1),
    },
    { ...base, id: JOURNEY_ORDERS.refunded, order_number: "MP3003", email: "ravi.n@example.com", status: "refunded", amount_refunded: 180, payment_reference: "pi_preview_j3", paid_at: t(20), shipped_at: t(18), delivered_at: t(15), created_at: t(20), updated_at: t(4) },
    { ...base, id: JOURNEY_ORDERS.partial, order_number: "MP3004", email: "grace.o@example.com", status: "partially_refunded", amount_refunded: 40, payment_reference: "pi_preview_j4", paid_at: t(2), created_at: t(2), updated_at: t(1) },
  ];

  return {
    tables: {
      orders,
      order_items: orders.map((o, i) => ({
        id: `0f0f0f0f-1000-4000-8000-00000000300${i + 1}`,
        order_id: o.id,
        kind: "goods",
        sku: "COV-SAT-M",
        product_title: "Satin White Cover",
        variant_title: "Size M",
        quantity: 4,
        returned_quantity: 0,
        unit_price: 45,
        total_price: 180,
        created_at: o.created_at,
      })),
    },
  };
}
