// Two CRM roles for the View and Edit split (ADR 0055), and one return to look
// at. Every name and address is made up.
//
//   --as crm-viewer@preview.local     View on Results, Orders, Returns, Email
//                                     campaigns, Email templates and Customers,
//                                     Edit on none of them
//   --as campaign-writer@preview.local  Email campaigns with Edit, without Send
//
//   Return  /settings/rma/0f0f0f0f-0000-4000-8000-00000000a701
//           (asks to return a cover from Order MP2001, in order-refunds.mjs)

export const CRM_VIEWER = { id: "00000000-0000-4000-8000-0000000007a1", email: "crm-viewer@preview.local" };
export const CAMPAIGN_WRITER = { id: "00000000-0000-4000-8000-0000000007a2", email: "campaign-writer@preview.local" };

const RMA = "0f0f0f0f-0000-4000-8000-00000000a701";
const ORDER = "0f0f0f0f-0000-4000-8000-000000002001";
const ORDER_ITEM = "0f0f0f0f-1000-4000-8000-000000002011";
const CUSTOMER = "00000000-0000-4000-8000-0000005e0c01";

export default function crmViewOnly({ now }) {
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
  return {
    users: [
      { ...CRM_VIEWER, user_metadata: { full_name: "Preview CRM Viewer" } },
      { ...CAMPAIGN_WRITER, user_metadata: { full_name: "Preview Campaign Writer" } },
    ],
    tables: {
      admin_roles: [
        role("role-crm-viewer", "crm-viewer", "CRM viewer", ["results", "orders", "returns", "campaigns", "email-templates", "customers"]),
        role("role-campaign-writer", "campaign-writer", "Campaign writer", ["campaigns", "campaigns-edit", "customers"]),
      ],
      admin_users: [
        member("member-crm-viewer", CRM_VIEWER, "crm-viewer", "role-crm-viewer"),
        member("member-campaign-writer", CAMPAIGN_WRITER, "campaign-writer", "role-campaign-writer"),
      ],
      rma_requests: [
        {
          id: RMA,
          order_id: ORDER,
          customer_id: CUSTOMER,
          resolution: "refund",
          status: "requested",
          reason: "wrong_size",
          customer_note: "The cover is too snug for my pillow.",
          admin_note: "Asked for a photo of the tag.",
          photo_urls: [],
          tracking_number: null,
          tracking_url: null,
          created_at: ago(2),
          updated_at: ago(2),
        },
      ],
      rma_request_items: [{ id: "0f0f0f0f-0000-4000-8000-00000000a711", rma_request_id: RMA, order_item_id: ORDER_ITEM, quantity: 1 }],
      rma_status_events: [
        {
          id: "0f0f0f0f-0000-4000-8000-00000000a721",
          rma_request_id: RMA,
          from_status: null,
          to_status: "requested",
          actor: "system",
          reason: "Customer submitted return request.",
          created_at: ago(2),
        },
      ],
    },
  };
}
