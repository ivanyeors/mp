export const STORE_VIEWER = { id: "00000000-0000-4000-8000-0000000000d6", email: "storeviewer@preview.local" };

export default function storeViewOnly() {
  const at = "2026-01-05T02:00:00Z";
  return {
    users: [{ ...STORE_VIEWER, user_metadata: { full_name: "Preview Store Viewer" } }],
    tables: {
      admin_roles: [
        {
          id: "role-store-viewer",
          key: "store-viewer",
          name: "Store viewer",
          description: "Sees Products, Configure, Rules Engine and Shipping, changes nothing",
          is_system: false,
          grants_all: false,
          permissions: ["products", "configure", "rules-engine", "shipping", "shipping-couriers"],
          created_at: at,
          updated_at: at,
        },
      ],
      admin_users: [
        {
          id: "member-store-viewer",
          auth_user_id: STORE_VIEWER.id,
          email: STORE_VIEWER.email,
          role: "store-viewer",
          role_id: "role-store-viewer",
          is_active: true,
          created_at: at,
          updated_at: at,
        },
      ],
    },
  };
}
