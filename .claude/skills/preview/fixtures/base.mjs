// Who signs in to the preview: one Owner, a Staff member with no
// permissions for checking what a refused page looks like
// (`preview shoot --as staff@preview.local …`), and a clerk with Inventory,
// Products, Orders, Analytics and Audit log but not Costings, who sees no cost
// price, cost at sale or margin (`preview shoot --as clerk@preview.local …`), and a
// CRM assistant with Customers and Orders but not Results, whose Customer page
// leaves out Results and Sizing photos (`preview shoot --as crm@preview.local …`).
//
// Every fixture file exports a function of { scenario, now } returning
// { users, tables, rpc }. Files load in name order; rows for the same table
// from several files are added together. All data here is made up.

export const OWNER = { id: "00000000-0000-4000-8000-000000000001", email: "owner@preview.local" };
export const STAFF = { id: "00000000-0000-4000-8000-000000000002", email: "staff@preview.local" };
export const CLERK = { id: "00000000-0000-4000-8000-000000000006", email: "clerk@preview.local" };
export const CRM = { id: "00000000-0000-4000-8000-000000000007", email: "crm@preview.local" };

export default function base({ scenario } = {}) {
  const at = "2026-01-05T02:00:00Z";
  // `--scenario shared-login`: the Owner login is a shared studio account with two Staff
  // profiles, so the header shows the "Who are you?" picker beside the breadcrumb.
  const profiles =
    scenario === "shared-login"
      ? ["Amy", "Ben"].map((name, i) => ({ id: `00000000-0000-4000-8000-0000005a000${i + 1}`, name, admin_user_id: "member-owner", archived_at: null, created_at: at, updated_at: at }))
      : [];
  return {
    users: [
      { ...OWNER, user_metadata: { full_name: "Preview Owner" } },
      { ...STAFF, user_metadata: { full_name: "Preview Staff" } },
      { ...CLERK, user_metadata: { full_name: "Preview Clerk" } },
      { ...CRM, user_metadata: { full_name: "Preview CRM" } },
    ],
    tables: {
      admin_roles: [
        { id: "role-owner", key: "owner", name: "Owner", description: "Everything", is_system: true, grants_all: true, permissions: [], created_at: at, updated_at: at },
        { id: "role-staff", key: "staff", name: "Staff", description: "No pages", is_system: false, grants_all: false, permissions: [], created_at: at, updated_at: at },
        { id: "role-clerk", key: "clerk", name: "Clerk", description: "Inventory, Products, Orders, Analytics and Audit log, no Costings", is_system: false, grants_all: false, permissions: ["inventory", "products", "media", "orders", "analytics", "audit-log"], created_at: at, updated_at: at },
        { id: "role-crm", key: "crm", name: "CRM", description: "Customers and Orders, no Results", is_system: false, grants_all: false, permissions: ["customers", "customers-edit", "customer-fittings", "orders"], created_at: at, updated_at: at },
      ],
      mp_staff: profiles,
      admin_users: [
        { id: "member-owner", auth_user_id: OWNER.id, email: OWNER.email, role: "owner", role_id: "role-owner", is_active: true, created_at: at, updated_at: at },
        { id: "member-staff", auth_user_id: STAFF.id, email: STAFF.email, role: "staff", role_id: "role-staff", is_active: true, created_at: at, updated_at: at },
        { id: "member-clerk", auth_user_id: CLERK.id, email: CLERK.email, role: "clerk", role_id: "role-clerk", is_active: true, created_at: at, updated_at: at },
        { id: "member-crm", auth_user_id: CRM.id, email: CRM.email, role: "crm", role_id: "role-crm", is_active: true, created_at: at, updated_at: at },
      ],
    },
    rpc: {
      is_admin_user: (_args, { user }) => Boolean(user),
    },
  };
}
