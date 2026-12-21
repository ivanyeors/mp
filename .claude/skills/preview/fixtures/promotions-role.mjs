// A promotions lead who writes FAQs, edits Discounts and watches Results, but
// holds neither Products nor API configs (PRD permissions-view-edit, slice 09).
// Page FAQs and the Discount editor list products the page read on the server,
// and Review SLA opens and saves on Results:
//   preview shoot --as promo@preview.local /settings/faq --click 'Page FAQs'
//   preview shoot --as promo@preview.local /settings/discounts/00000000-0000-4000-8000-00000000c001
//   preview shoot --as promo@preview.local /settings/results --click 'Toggle Review SLA'

export const PROMO = { id: "00000000-0000-4000-8000-000000000009", email: "promo@preview.local" };

export default function promotionsRole() {
  const at = "2026-01-05T02:00:00Z";
  return {
    users: [{ ...PROMO, user_metadata: { full_name: "Preview Promotions" } }],
    tables: {
      admin_roles: [
        {
          id: "role-promotions",
          key: "promotions",
          name: "Promotions",
          description: "FAQ, Discounts and Results, no Products or API configs",
          is_system: false,
          grants_all: false,
          permissions: ["faq", "discounts", "discounts-edit", "results"],
          created_at: at,
          updated_at: at,
        },
      ],
      admin_users: [
        { id: "member-promo", auth_user_id: PROMO.id, email: PROMO.email, role: "promotions", role_id: "role-promotions", is_active: true, created_at: at, updated_at: at },
      ],
    },
  };
}
