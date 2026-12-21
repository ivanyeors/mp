// Refund money as its own row under Orders and Returns (ADR 0055). Every name,
// figure and address is made up.
//
//   --as orders-editor@preview.local    Orders and Returns with Edit, without
//                                       Refund money
//   --as orders-refunder@preview.local  the same, with Refund money on both
//
//   Order   /settings/orders/0f0f0f0f-0000-4000-8000-000000002001
//           (MP2001, paid by card, in order-refunds.mjs)
//   Order   /settings/orders/0f0f0f0f-0000-4000-8000-0000000012c1
//           (MP2012, a customised Order whose customer asked for a refund)
//   Return  /settings/rma/0f0f0f0f-0000-4000-8000-0000000012d1
//           (a received return of a cover from MP2001, to be refunded)

export const ORDERS_EDITOR = { id: "00000000-0000-4000-8000-0000000012a1", email: "orders-editor@preview.local" };
export const ORDERS_REFUNDER = { id: "00000000-0000-4000-8000-0000000012a2", email: "orders-refunder@preview.local" };

const SHOP = "0f0f0f0f-0000-4000-8000-000000002001";
const SHOP_ITEM = "0f0f0f0f-1000-4000-8000-000000002011";
const RESULT = "0f0f0f0f-0000-4000-8000-0000000012c1";
const RMA = "0f0f0f0f-0000-4000-8000-0000000012d1";

export default function refundMoney({ now }) {
  const at = "2026-01-05T02:00:00Z";
  const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const role = (id, key, name, permissions) => ({
    id,
    key,
    name,
    description: null,
    is_system: false,
    grants_all: false,
    permissions,
    created_at: at,
    updated_at: at,
  });
  const member = (id, user, roleKey, roleId) => ({
    id,
    auth_user_id: user.id,
    email: user.email,
    role: roleKey,
    role_id: roleId,
    is_active: true,
    created_at: at,
    updated_at: at,
  });
  const editKeys = ["orders", "orders-edit", "returns", "returns-edit"];
  return {
    users: [
      { ...ORDERS_EDITOR, user_metadata: { full_name: "Preview Orders Editor" } },
      { ...ORDERS_REFUNDER, user_metadata: { full_name: "Preview Orders Refunder" } },
    ],
    tables: {
      admin_roles: [
        role("role-orders-editor", "orders-editor", "Orders editor", editKeys),
        role("role-orders-refunder", "orders-refunder", "Orders refunder", [...editKeys, "orders-refund", "returns-refund"]),
      ],
      admin_users: [
        member("member-orders-editor", ORDERS_EDITOR, "orders-editor", "role-orders-editor"),
        member("member-orders-refunder", ORDERS_REFUNDER, "orders-refunder", "role-orders-refunder"),
      ],
      orders: [
        {
          id: RESULT,
          order_number: "MP2012",
          email: "siew.hoon@example.com",
          status: "delivered",
          currency: "SGD",
          subtotal: 460,
          discount_amount: 0,
          coupon_code: null,
          coupon_id: null,
          shipping_amount: 0,
          tax_amount: 0,
          points_spent: 0,
          total: 460,
          amount_captured: 460,
          amount_refunded: 0,
          payment_method: "stripe",
          payment_reference: "pi_preview_request",
          paid_at: ago(20),
          shipped_at: ago(14),
          delivered_at: ago(12),
          shipping_address: { name: "Lim Siew Hoon", line1: "8 Example Lane", city: "Singapore", postal_code: "000000", country: "SG" },
          billing_address: null,
          customer_id: null,
          notes: null,
          internal_notes: null,
          needs_attention: false,
          locale: "en-US",
          phone: null,
          refund_request_status: "requested",
          refund_requested_at: ago(1),
          refund_request_note: "The pillow is too high for me; I can bring it to the studio.",
          created_at: ago(20),
          updated_at: ago(1),
        },
      ],
      order_items: [
        {
          id: "0f0f0f0f-1000-4000-8000-0000000012c2",
          order_id: RESULT,
          kind: "goods",
          sku: "RESULT-ESSENTIAL-M",
          product_title: "Customised Mpillow M",
          variant_title: "Essential",
          quantity: 1,
          returned_quantity: 0,
          unit_price: 460,
          total_price: 460,
          unit_cost: 92,
          total_cost: 92,
          customization_snapshot: {
            result_id: "res_preview_request",
            product_type: "pillow",
            assigned_size: "M",
            assigned_tier: "essential",
            build_lines: [{ item_id: 3, quantity: 1, role: "cover", name: "Satin White Cover M" }],
          },
          created_at: ago(20),
        },
      ],
      order_payments: [
        { id: "pay_preview_request", order_id: RESULT, type: "charge", amount: 460, currency: "SGD", stripe_object_id: "pi_preview_request", metadata: {}, occurred_at: ago(20), created_at: ago(20) },
      ],
      order_timeline: [
        { id: "tl_preview_request_1", order_id: RESULT, event_type: "paid", message: "Payment received via Stripe", metadata: {}, created_at: ago(20) },
        { id: "tl_preview_request_2", order_id: RESULT, event_type: "refund_requested", message: "Customer asked for a refund", metadata: {}, created_at: ago(1) },
      ],
      rma_requests: [
        {
          id: RMA,
          order_id: SHOP,
          customer_id: null,
          resolution: "refund",
          status: "received",
          reason: "wrong_size",
          customer_note: "The cover is too loose on my pillow.",
          admin_note: "Cover back in the studio, tags on.",
          photo_urls: [],
          tracking_number: null,
          tracking_url: null,
          created_at: ago(4),
          updated_at: ago(1),
        },
      ],
      rma_request_items: [{ id: "0f0f0f0f-0000-4000-8000-0000000012d2", rma_request_id: RMA, order_item_id: SHOP_ITEM, quantity: 1 }],
      rma_status_events: [
        { id: "0f0f0f0f-0000-4000-8000-0000000012d3", rma_request_id: RMA, from_status: null, to_status: "requested", actor: "system", reason: "Customer submitted return request.", created_at: ago(4) },
        { id: "0f0f0f0f-0000-4000-8000-0000000012d4", rma_request_id: RMA, from_status: "requested", to_status: "approved", actor: "staff", reason: null, created_at: ago(3) },
        { id: "0f0f0f0f-0000-4000-8000-0000000012d5", rma_request_id: RMA, from_status: "approved", to_status: "received", actor: "staff", reason: null, created_at: ago(1) },
      ],
    },
  };
}
