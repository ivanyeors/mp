// A merchandiser who edits Products and sees Costings but cannot change cost
// (PRD permissions-view-edit, slice 06). The variant has a stored cost, so the
// dialog shows it read-only and saving a new price leaves it alone. The
// variant names an inventory item so no Legacy banner offers "edited" text for
// --click Edit to land on first.
//   preview shoot --as merch@preview.local /settings/products/00000000-0000-4000-8000-0000000000e6 --click Edit

export const MERCH = { id: "00000000-0000-4000-8000-0000000000d8", email: "merch@preview.local" };

export default function productCostView() {
  const at = "2026-01-05T02:00:00Z";
  return {
    users: [{ ...MERCH, user_metadata: { full_name: "Preview Merchandiser" } }],
    tables: {
      admin_roles: [
        {
          id: "role-merch",
          key: "merch",
          name: "Merchandiser",
          description: "Edits Products, sees Costings without changing them",
          is_system: false,
          grants_all: false,
          permissions: ["products", "products-edit", "media", "costings"],
          created_at: at,
          updated_at: at,
        },
      ],
      admin_users: [
        {
          id: "member-merch",
          auth_user_id: MERCH.id,
          email: MERCH.email,
          role: "merch",
          role_id: "role-merch",
          is_active: true,
          created_at: at,
          updated_at: at,
        },
      ],
      products: [
        {
          id: "00000000-0000-4000-8000-0000000000e6",
          slug: "travel-pouch",
          product_type: "accessory",
          status: "draft",
          featured: false,
          category_id: null,
          tags: [],
          content: { "en-US": { title: "Travel Pouch", description: "A zip pouch for a travel pillow.", body: "" } },
          created_at: at,
          updated_at: at,
        },
      ],
      product_variants: [
        {
          id: "00000000-0000-4000-8000-0000000000e7",
          product_id: "00000000-0000-4000-8000-0000000000e6",
          sku: "TP-M",
          title: "Medium",
          option1: null,
          price: 39,
          cost_price: 12.5,
          item_id: 9101,
          currency: "SGD",
          track_inventory: true,
          stock_quantity: 4,
          is_active: true,
          position: 0,
        },
      ],
    },
  };
}
