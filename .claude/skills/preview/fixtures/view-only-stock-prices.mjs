// A stock checker who sees Inventory, Costings and Discounts and changes none
// of them: View without Edit on each (PRD permissions-view-edit, slice 06).
//   preview shoot --as stockviewer@preview.local /settings/inventory
//   preview shoot --as stockviewer@preview.local /settings/inventory --click Covers
//   preview shoot --as stockviewer@preview.local /settings/costings
//   preview shoot --as stockviewer@preview.local /settings/costings/services
//   preview shoot --as stockviewer@preview.local /settings/discounts
//   preview shoot --as stockviewer@preview.local /settings/discounts/00000000-0000-4000-8000-00000000c001

export const STOCK_VIEWER = { id: "00000000-0000-4000-8000-0000000000d7", email: "stockviewer@preview.local" };

export default function viewOnlyStockPrices() {
  const at = "2026-01-05T02:00:00Z";
  return {
    users: [{ ...STOCK_VIEWER, user_metadata: { full_name: "Preview Stock Viewer" } }],
    tables: {
      admin_roles: [
        {
          id: "role-stock-viewer",
          key: "stock-viewer",
          name: "Stock viewer",
          description: "Sees Inventory, Costings and Discounts, changes nothing",
          is_system: false,
          grants_all: false,
          permissions: ["inventory", "costings", "discounts"],
          created_at: at,
          updated_at: at,
        },
      ],
      admin_users: [
        {
          id: "member-stock-viewer",
          auth_user_id: STOCK_VIEWER.id,
          email: STOCK_VIEWER.email,
          role: "stock-viewer",
          role_id: "role-stock-viewer",
          is_active: true,
          created_at: at,
          updated_at: at,
        },
      ],
    },
  };
}
