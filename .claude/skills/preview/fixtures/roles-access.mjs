// The Roles tab (PRD permissions-view-edit, slice 03a). A studio lead who can
// edit roles but holds only some pages: CRM is theirs to change with most
// rows locked, while Fulfilment and Clerk hold pages they lack and read only.
// Fulfilment and Marketing give the Compare view more than one column. Front
// desk holds Users & permissions without Roles: it sees Members, Staff
// profiles and Telegram, with each role's name and answers but no grants.
//   preview shoot --as lead@preview.local '/settings/users?tab=roles'
//   preview shoot --as desk@preview.local '/settings/users'
//   preview shoot --as lead@preview.local '/settings/users?tab=roles&role=role-crm'
//   preview shoot '/settings/users?tab=roles&role=role-fulfilment'

export const LEAD = { id: "00000000-0000-4000-8000-0000000000d1", email: "lead@preview.local" };
export const PACKER = { id: "00000000-0000-4000-8000-0000000000d2", email: "packer@preview.local" };
export const DESK = { id: "00000000-0000-4000-8000-0000000000d3", email: "desk@preview.local" };
export const COVER = { id: "00000000-0000-4000-8000-0000000000d4", email: "cover@preview.local" };

export default function rolesAccess() {
  const at = "2026-01-05T02:00:00Z";
  const role = (id, key, name, description, permissions) => ({
    id,
    key,
    name,
    description,
    is_system: false,
    grants_all: false,
    permissions,
    created_at: at,
    updated_at: at,
  });
  const profile = (n, name, member) => ({
    id: `00000000-0000-4000-8000-0000005e000${n}`,
    name,
    admin_user_id: member,
    archived_at: null,
    created_at: at,
    updated_at: at,
  });
  return {
    users: [
      { ...LEAD, user_metadata: { full_name: "Preview Studio Lead" } },
      { ...PACKER, user_metadata: { full_name: "Preview Packer" } },
      { ...DESK, user_metadata: { full_name: "Preview Front Desk" } },
      { ...COVER, user_metadata: { full_name: "Preview Cover" } },
    ],
    tables: {
      admin_roles: [
        role("role-studio-lead", "studio-lead", "Studio lead", "Runs the studio day to day and sets up roles", [
          "users", "users-edit", "users-roles", "users-roles-edit",
          "customers", "customers-edit", "customer-fittings",
          "orders", "orders-edit",
          "results", "results-edit",
          "appointments", "appointments-edit",
          "analytics",
          "telegram.google-review-reply",
        ]),
        role("role-fulfilment", "fulfilment", "Fulfilment", "Packs, ships and handles returns", [
          "orders", "orders-edit", "orders-refund",
          "returns", "returns-edit",
          "results", "results-edit",
          "inventory", "inventory-edit",
          "configure", "configure-edit",
          "shipping", "shipping-couriers",
        ]),
        role("role-marketing", "marketing", "Marketing", null, [
          "media", "media-edit",
          "campaigns", "campaigns-edit",
          "email-templates",
          "page-builder", "page-builder-edit",
          "blogs", "blogs-edit",
          "faq", "faq-edit",
          "analytics",
        ]),
        role("role-front-desk", "front-desk", "Front desk", "Signs people in and sets up their logins", ["users", "users-edit"]),
      ],
      admin_users: [
        { id: "member-lead", auth_user_id: LEAD.id, email: LEAD.email, role: "studio-lead", role_id: "role-studio-lead", is_active: true, created_at: at, updated_at: at },
        { id: "member-packer", auth_user_id: PACKER.id, email: PACKER.email, role: "fulfilment", role_id: "role-fulfilment", is_active: true, created_at: at, updated_at: at },
        { id: "member-desk", auth_user_id: DESK.id, email: DESK.email, role: "front-desk", role_id: "role-front-desk", is_active: true, created_at: at, updated_at: at },
        { id: "member-cover", auth_user_id: COVER.id, email: COVER.email, role: "front-desk", role_id: "role-front-desk", is_active: true, created_at: at, updated_at: at },
      ],
      mp_staff: [profile(1, "Amy", "member-packer"), profile(2, "Ben", "member-packer"), profile(3, "Priya", "member-lead")],
    },
  };
}
